"""Base class for the five compliant publisher adapters.

HARD-NO-DELETE is structural: PublishAdapter exposes no delete method, no
adapter may call an outbound DELETE, and receipts are appended to the immutable
published_ledger.jsonl hash chain (S4 entry schema, JCS hash).
"""
from __future__ import annotations

import hashlib
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))

from hard_no_delete import guard_adapter, guard_manifest, guard_oauth_scopes, guard_request_or_raise  # noqa: E402
from verify_append_only import (  # noqa: E402
    GENESIS,
    _validate_published_entry,
    append_entry,
    canonical_entry_hash,
    read_ledger_entries,
    verify_ledger,
)
from common import read_json  # noqa: E402

DEFAULT_LEDGER = ROOT / "published_ledger.jsonl"
PUBLISHED_LEDGER_SCHEMA = ROOT / "os" / "schemas" / "published_ledger_entry.schema.json"
LEDGER_SCHEMA_VERSION = "2026.12.1"


class PublishAdapter:
    """Base publish adapter. There is deliberately no delete method."""

    platform = "unknown"
    skill = "video.multi-platform-publisher@1.0.0"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | Path | None = None) -> dict[str, Any]:
        raise NotImplementedError

    def _ledger_platform(self, fmt: str) -> str:
        if self.platform == "youtube":
            return "youtube_long" if fmt == "long" else "youtube_shorts"
        return self.platform

    def build_receipt_entry(
        self,
        *,
        video_id: str,
        video_sha256: str,
        external_id: str | None = None,
        url: str | None = None,
        item: dict[str, Any] | None = None,
        overrides: dict[str, Any] | None = None,
        seq: int = 1,
        prev_hash: str = GENESIS,
    ) -> dict[str, Any]:
        """Construct a complete S4 published ledger entry from upload context."""
        ctx = item if isinstance(item, dict) else {}
        extra = overrides if isinstance(overrides, dict) else {}
        fmt = str(extra.get("format") or ctx.get("format") or ctx.get("kind") or "short")
        platform = str(extra.get("platform") or self._ledger_platform(fmt))
        publish_mode = extra.get("publish_mode") or ctx.get("publish_mode") or (
            "rumble_studio_drop_bundle" if platform == "rumble" else "api_published"
        )
        external_video_id = extra.get("external_video_id") or external_id or video_id
        external_url = extra.get("external_url") or url or ctx.get("external_url")
        thumbnail_sha = extra.get("thumbnail_sha256") or ctx.get("thumbnail_sha256")
        if not thumbnail_sha:
            thumb_path = ctx.get("thumbnail_path")
            if isinstance(thumb_path, str) and Path(thumb_path).is_file():
                thumbnail_sha = hashlib.sha256(Path(thumb_path).read_bytes()).hexdigest()
        published_at = (
            extra.get("published_at_utc")
            or ctx.get("published_at_utc")
            or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        )
        entry: dict[str, Any] = {
            "schema_version": LEDGER_SCHEMA_VERSION,
            "seq": seq,
            "prev_hash": prev_hash,
            "episode_id": extra.get("episode_id") or ctx.get("episode_id"),
            "run_id": extra.get("run_id") or ctx.get("run_id") or ctx.get("runId"),
            "platform": platform,
            "format": fmt,
            "publish_mode": publish_mode,
            "external_video_id": str(external_video_id),
            "external_url": external_url,
            "video_sha256": video_sha256,
            "thumbnail_sha256": thumbnail_sha,
            "clip_keys": extra.get("clip_keys") or ctx.get("clip_keys"),
            "provenance_hashes": extra.get("provenance_hashes") or ctx.get("provenance_hashes"),
            "title": extra.get("title") or ctx.get("title"),
            "attribution_text": extra.get("attribution_text") or ctx.get("attribution_text"),
            "published_at_utc": published_at,
            "status": extra.get("status") or ctx.get("status") or "published",
        }
        entry["entry_hash"] = canonical_entry_hash(entry)
        return entry

    def record_receipt(
        self,
        *,
        video_id: str,
        video_sha256: str,
        ledger_path: str | Path | None = None,
        url: str | None = None,
        external_id: str | None = None,
        item: dict[str, Any] | None = None,
        **overrides: Any,
    ) -> dict[str, Any]:
        path = Path(ledger_path) if ledger_path else DEFAULT_LEDGER
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            existing, read_errors = read_ledger_entries(path)
        else:
            existing, read_errors = [], []
        if read_errors:
            return {"ok": False, "error": "LEDGER_INVALID", "details": read_errors}
        seq = len(existing) + 1
        prev_hash = existing[-1].get("entry_hash") if existing else GENESIS
        entry = self.build_receipt_entry(
            video_id=video_id,
            video_sha256=video_sha256,
            external_id=external_id,
            url=url,
            item=item,
            overrides=overrides,
            seq=seq,
            prev_hash=prev_hash,
        )
        schema_errors = _validate_published_entry(entry, idx=seq)
        if schema_errors:
            # Never append an invalid line to the immutable ledger.
            return {"ok": False, "error": "RECEIPT_SCHEMA_FAILED", "details": schema_errors, "entry": entry}
        try:
            appended = append_entry(path, entry)
        except Exception as exc:
            return {"ok": False, "error": "LEDGER_APPEND_FAILED", "details": str(exc)}
        summary, ledger_errors = verify_ledger(path)
        if ledger_errors:
            return {"ok": False, "error": "LEDGER_INVALID", "details": ledger_errors, "entry": appended}
        return {"ok": True, "entry": appended, "ledger": summary}

    def health(self) -> dict[str, Any]:
        violations = guard_adapter(self)
        return {"ok": len(violations) == 0, "platform": self.platform, "violations": violations}


def guarded_transport(transport: Callable[..., dict[str, Any]], method: str, url: str, **kwargs: Any) -> dict[str, Any]:
    """Outbound HTTP interceptor: aborts any DELETE call before transport runs."""
    guard_request_or_raise(method, url)
    return transport(method, url, **kwargs)


def manifest_safe(manifest: dict[str, Any]) -> list[dict[str, Any]]:
    return guard_manifest(manifest)


def scopes_safe(scopes: str | list[str] | None) -> list[dict[str, Any]]:
    if scopes is None:
        return []
    return guard_oauth_scopes(scopes)

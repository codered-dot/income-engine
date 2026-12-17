"""Base class for the five compliant publisher adapters.

HARD-NO-DELETE is structural: PublishAdapter exposes no delete method, no
adapter may call an outbound DELETE, and receipts are appended to the immutable
published_ledger.jsonl hash chain.
"""
from __future__ import annotations

import json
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
from verify_append_only import append_entry, verify_ledger  # noqa: E402
from common import read_json, validate_schema  # noqa: E402

DEFAULT_LEDGER = ROOT / "published_ledger.jsonl"
PUBLISHED_LEDGER_SCHEMA = ROOT / "os" / "schemas" / "published_ledger_entry.schema.json"


class PublishAdapter:
    """Base publish adapter. There is deliberately no delete method."""

    platform = "unknown"
    skill = "video.multi-platform-publisher@1.0.0"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | Path | None = None) -> dict[str, Any]:
        raise NotImplementedError

    def record_receipt(self, *, video_id: str, video_sha256: str, ledger_path: str | Path | None = None, url: str | None = None, external_id: str | None = None) -> dict[str, Any]:
        path = Path(ledger_path) if ledger_path else DEFAULT_LEDGER
        entry_payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "agent": "video",
            "action": "PUBLISH_RECEIPT",
            "platform": self.platform,
            "video_id": video_id,
            "video_sha256": video_sha256,
            "receipt": True,
            "skill": self.skill,
        }
        if url:
            entry_payload["url"] = url
        if external_id:
            entry_payload["external_id"] = external_id
        entry = append_entry(path, entry_payload)
        schema_errors = validate_schema(entry, read_json(PUBLISHED_LEDGER_SCHEMA))
        if schema_errors:
            # Append is immutable; report failure so the caller halts and never retries a deletion.
            return {"ok": False, "error": "RECEIPT_SCHEMA_FAILED", "details": schema_errors, "entry": entry}
        summary, ledger_errors = verify_ledger(path)
        if ledger_errors:
            return {"ok": False, "error": "LEDGER_INVALID", "details": ledger_errors, "entry": entry}
        return {"ok": True, "entry": entry, "ledger": summary}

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

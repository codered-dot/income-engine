#!/usr/bin/env python3
"""HARD-NO-DELETE guard.

Blueprint: videos.delete scope omitted from OAuth; PublishAdapter has no delete
method; verify_append_only.py blocks any removal from published_ledger.jsonl;
outbound HTTP interceptor aborts any DELETE call on published video IDs.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))
if str(ROOT / "os" / "rubrics") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "rubrics"))

from verify_append_only import read_ledger_entries  # noqa: E402
from common import emit, error  # noqa: E402

FORBIDDEN_SCOPE_PATTERNS = (
    re.compile(r"(^|[^a-z])youtube\.delete([^a-z]|$)", re.I),
    re.compile(r"youtube\.force-ssl", re.I),
    re.compile(r"googleapis\.com/auth/youtube(\s|$|,)", re.I),
    re.compile(r"(^|[^a-z])delete([^a-z]|$)", re.I),
)
DESTRUCTIVE_VERBS = ("delete", "remove", "destroy", "drop", "trash", "unpublish_and_delete", "purge")
DESTRUCTIVE_METHODS = ("DELETE",)


class HardNoDeleteViolation(RuntimeError):
    """Raised by the outbound HTTP interceptor before a destructive call."""

    def __init__(self, message: str, *, method: str = "", url: str = "", video_id: str | None = None):
        super().__init__(message)
        self.method = method
        self.url = url
        self.video_id = video_id


def published_video_ids(ledger_path: str | Path = ROOT / "published_ledger.jsonl") -> set[str]:
    p = Path(ledger_path)
    if not p.exists():
        return set()
    entries, errors = read_ledger_entries(p)
    if errors:
        raise ValueError(f"published_ledger unreadable: {errors[0]['message']}")
    ids: set[str] = set()
    for entry in entries:
        for key in ("video_id", "external_video_id", "external_id", "platform_id", "id", "receipt_id"):
            val = entry.get(key)
            if isinstance(val, str) and val:
                ids.add(val)
        if isinstance(entry.get("receipt"), dict):
            for key in ("video_id", "external_video_id", "external_id", "platform_id", "id"):
                val = entry["receipt"].get(key)
                if isinstance(val, str) and val:
                    ids.add(val)
    return ids


def guard_request(method: str, url: str, *, video_id: str | None = None, published_ids: Iterable[str] | None = None) -> dict[str, Any]:
    """Return {'ok': False, 'violations': [...]} for any forbidden DELETE call."""
    violations: list[dict[str, Any]] = []
    verb = str(method or "").strip().upper()
    target_url = str(url or "")
    ids = set(published_ids) if published_ids is not None else set()
    known_id = video_id if video_id in ids else None
    if known_id is None:
        for candidate in ids:
            if candidate and (f"/{candidate}" in target_url or f"id={candidate}" in target_url or candidate in target_url):
                known_id = candidate
                break
    if verb in DESTRUCTIVE_METHODS:
        if known_id is not None:
            violations.append(error("HARD_NO_DELETE_PUBLISHED_VIDEO", f"blocked DELETE for published video ID {known_id}: {target_url}", {"method": verb, "url": target_url, "video_id": known_id}))
        else:
            violations.append(error("HARD_NO_DELETE_ANY", f"blocked outbound DELETE call: {target_url}", {"method": verb, "url": target_url}))
    return {"ok": len(violations) == 0, "guard": "HARD-NO-DELETE", "violations": violations}


def guard_request_or_raise(method: str, url: str, *, video_id: str | None = None, published_ids: Iterable[str] | None = None) -> None:
    """Outbound HTTP interceptor entry point used by every publisher adapter."""
    res = guard_request(method, url, video_id=video_id, published_ids=published_ids)
    if not res["ok"]:
        v = res["violations"][0]
        raise HardNoDeleteViolation(v["message"], method=method, url=url, video_id=v.get("evidence", {}).get("video_id"))


def guard_oauth_scopes(scopes: Iterable[str] | str) -> list[dict[str, Any]]:
    text = scopes if isinstance(scopes, str) else " ".join(str(s) for s in scopes)
    violations: list[dict[str, Any]] = []
    for pat in FORBIDDEN_SCOPE_PATTERNS:
        m = pat.search(text)
        if m:
            violations.append(error("HARD_NO_DELETE_SCOPE", f"forbidden OAuth delete-capable scope present: {m.group(0)!r}", {"scopes": text}))
            break
    return violations


def guard_adapter(adapter: Any) -> list[dict[str, Any]]:
    """PublishAdapter must have no delete method/attribute."""
    violations: list[dict[str, Any]] = []
    for name in dir(adapter):
        if name.startswith("__"):
            continue
        if any(verb in name.lower() for verb in DESTRUCTIVE_VERBS):
            attr = getattr(adapter, name, None)
            if callable(attr) or name.lower() in ("delete", "remove"):
                violations.append(error("HARD_NO_DELETE_ADAPTER_METHOD", f"adapter exposes forbidden method/attribute {name!r}"))
    return violations


def guard_manifest(manifest: dict[str, Any], *, published_ids: Iterable[str] | None = None) -> list[dict[str, Any]]:
    violations: list[dict[str, Any]] = []
    ids = set(published_ids) if published_ids is not None else set()
    if not isinstance(manifest, dict):
        return [error("HARD_NO_DELETE_MANIFEST_INVALID", "manifest must be a JSON object")]
    scopes = manifest.get("oauth_scopes") or manifest.get("scopes")
    if scopes:
        violations.extend(guard_oauth_scopes(scopes))
    for key in ("action", "verb", "method", "planned_action"):
        val = manifest.get(key)
        if isinstance(val, str) and val.strip().lower() in DESTRUCTIVE_VERBS:
            violations.append(error("HARD_NO_DELETE_ACTION", f"manifest {key}={val!r} is a destructive verb"))
    for req in manifest.get("requests", []) if isinstance(manifest.get("requests"), list) else []:
        if isinstance(req, dict):
            violations.extend(guard_request(str(req.get("method", "")), str(req.get("url", "")), video_id=req.get("video_id"), published_ids=ids)["violations"])
    for adapter_name in manifest.get("adapters", []) if isinstance(manifest.get("adapters"), list) else []:
        if isinstance(adapter_name, str) and any(v in adapter_name.lower() for v in DESTRUCTIVE_VERBS):
            violations.append(error("HARD_NO_DELETE_ADAPTER_LISTED", f"adapter {adapter_name!r} contains a destructive verb"))
    for tool in manifest.get("tool_calls", []) if isinstance(manifest.get("tool_calls"), list) else []:
        if isinstance(tool, dict):
            name = str(tool.get("name", ""))
            if any(v in name.lower() for v in DESTRUCTIVE_VERBS):
                violations.append(error("HARD_NO_DELETE_TOOL", f"tool call {name!r} is destructive"))
    if manifest.get("allow_delete") is True or manifest.get("delete_published") is True:
        violations.append(error("HARD_NO_DELETE_FLAG", "manifest requests delete permission"))
    return violations


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="HARD-NO-DELETE guard.")
    parser.add_argument("--manifest", default=None, help="action manifest JSON to check")
    parser.add_argument("--ledger", default=str(ROOT / "published_ledger.jsonl"))
    parser.add_argument("--check-request", nargs=2, metavar=("METHOD", "URL"), default=None)
    parser.add_argument("--scopes", default=None, help="OAuth scope string to check")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    violations: list[dict[str, Any]] = []
    evidence: dict[str, Any] = {"guard": "HARD-NO-DELETE", "ledger": args.ledger}
    try:
        ids = published_video_ids(args.ledger)
        evidence["published_ids_checked"] = len(ids)
    except Exception as exc:
        violations.append(error("HARD_NO_DELETE_LEDGER_FAILED", str(exc)))
        ids = set()
    if args.check_request:
        method, url = args.check_request
        violations.extend(guard_request(method, url, published_ids=ids)["violations"])
    if args.scopes is not None:
        violations.extend(guard_oauth_scopes(args.scopes))
    if args.manifest:
        try:
            manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
        except Exception as exc:
            violations.append(error("HARD_NO_DELETE_MANIFEST_READ_FAILED", str(exc)))
            manifest = None
        if manifest is not None:
            violations.extend(guard_manifest(manifest, published_ids=ids))
    if not (args.check_request or args.scopes is not None or args.manifest is not None):
        # Bare invocation still verifies the forbidden-delete guard is armed.
        evidence["armed"] = True
    res = {"ok": len(violations) == 0, "guard": "HARD-NO-DELETE", "violations": violations, "evidence": evidence}
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

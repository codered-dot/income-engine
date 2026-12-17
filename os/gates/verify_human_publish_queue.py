#!/usr/bin/env python3
"""Validate os/state/human-publish-queue.json (S7) and keep loop/upload-queue.json clean.

S7 rules:
- Manual 1-tap human fallback drops live ONLY in os/state/human-publish-queue.json.
- loop/upload-queue.json stays strictly for automated retry/window scheduling;
  it may carry status HANDED_OFF_TO_HUMAN_QUEUE but must not embed manual bundle
  records/fallback fields.
- Every queue item validates against os/schemas/human_publish_queue_item.schema.json.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))

from common import emit, error, read_json, validate_schema  # noqa: E402

QUEUE_PATH = ROOT / "os" / "state" / "human-publish-queue.json"
QUEUE_SCHEMA = ROOT / "os" / "schemas" / "human_publish_queue_item.schema.json"
LOOP_UPLOAD_QUEUE = ROOT / "loop" / "upload-queue.json"
FORBIDDEN_LOOP_KEYS = {
    "fallback_mode", "one_tap_upload_url", "bundle_assets", "copy_paste_metadata",
    "human_completion_receipt", "queue_id",
}
ROUTE_BY_PLATFORM = {
    "rumble": ("RUMBLE_STUDIO_DROP_BUNDLE", "https://rumble.com/upload.php"),
    "odysee": ("ODYSEE_STAGED_HUMAN_UPLOAD", "https://odysee.com/$/upload"),
}


def _sanitize_schema(node: Any) -> Any:
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            if k in ("format", "uniqueItems") and not isinstance(v, dict):
                continue
            out[k] = _sanitize_schema(v)
        return out
    if isinstance(node, list):
        return [_sanitize_schema(v) for v in node]
    return node


def _is_uri(value: Any) -> bool:
    if not isinstance(value, str) or not value or any(ch.isspace() for ch in value):
        return False
    p = urlparse(value)
    return p.scheme in ("http", "https") and bool(p.netloc)


def _is_datetime(value: Any) -> bool:
    if not isinstance(value, str) or not value:
        return False
    raw = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        return datetime.fromisoformat(raw).tzinfo is not None
    except ValueError:
        return False


def validate_queue_item(item: dict[str, Any], schema: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    errs: list[dict[str, Any]] = []
    if schema is None:
        schema = read_json(QUEUE_SCHEMA)
    for msg in validate_schema(item, _sanitize_schema(schema)):
        errs.append(error("HUMAN_QUEUE_SCHEMA", msg))
    if not isinstance(item, dict):
        return errs
    platform = item.get("platform")
    if platform in ROUTE_BY_PLATFORM:
        mode, url = ROUTE_BY_PLATFORM[platform]
        if item.get("fallback_mode") != mode:
            errs.append(error("HUMAN_QUEUE_ROUTE_MISMATCH", f"platform {platform} requires fallback_mode {mode}"))
        if item.get("one_tap_upload_url") != url:
            errs.append(error("HUMAN_QUEUE_ROUTE_MISMATCH", f"platform {platform} requires one_tap_upload_url {url}"))
    for field in ("created_at_utc", "expires_at_utc"):
        if isinstance(item.get(field), str) and not _is_datetime(item[field]):
            errs.append(error("HUMAN_QUEUE_TIME_INVALID", f"{field} must be an ISO-8601 date-time"))
    bundle = item.get("bundle_assets")
    if isinstance(bundle, dict):
        for field in ("video_download_url", "thumbnail_download_url"):
            if isinstance(bundle.get(field), str) and not _is_uri(bundle[field]):
                errs.append(error("HUMAN_QUEUE_URI_INVALID", f"bundle_assets.{field} must be an http(s) URI"))
    receipt = item.get("human_completion_receipt")
    if isinstance(receipt, dict):
        if isinstance(receipt.get("external_url"), str) and not _is_uri(receipt["external_url"]):
            errs.append(error("HUMAN_QUEUE_URI_INVALID", "human_completion_receipt.external_url must be an http(s) URI"))
        if isinstance(receipt.get("confirmed_at_utc"), str) and not _is_datetime(receipt["confirmed_at_utc"]):
            errs.append(error("HUMAN_QUEUE_TIME_INVALID", "human_completion_receipt.confirmed_at_utc must be an ISO-8601 date-time"))
    return errs


def load_queue(path: Path) -> tuple[list[Any], list[dict[str, Any]]]:
    if not path.exists():
        return [], [error("HUMAN_QUEUE_MISSING", f"queue missing: {path}")]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [], [error("HUMAN_QUEUE_UNREADABLE", str(exc))]
    if isinstance(data, list):
        return data, []
    if isinstance(data, dict) and isinstance(data.get("items"), list):
        return data["items"], []
    return [], [error("HUMAN_QUEUE_SHAPE", "queue must be a JSON array or an object with items[]")]


def loop_queue_violations(path: Path) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    if not path.exists():
        return errors
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [error("LOOP_UPLOAD_QUEUE_UNREADABLE", str(exc))]

    def walk(node: Any, at: str) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in FORBIDDEN_LOOP_KEYS:
                    errors.append(error("LOOP_QUEUE_MANUAL_MIX_FORBIDDEN", f"{at}.{key}: manual human fallback fields must stay in os/state/human-publish-queue.json"))
                walk(value, f"{at}.{key}")
        elif isinstance(node, list):
            for idx, value in enumerate(node):
                walk(value, f"{at}[{idx}]")

    walk(data, "$")
    return errors


def validate_human_publish_queue(*, queue_path: str | Path = QUEUE_PATH, loop_upload_path: str | Path = LOOP_UPLOAD_QUEUE) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    qp = Path(queue_path)
    items, load_errors = load_queue(qp)
    errors.extend(load_errors)
    schema = read_json(QUEUE_SCHEMA)
    seen_ids: set[str] = set()
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            errors.append(error("HUMAN_QUEUE_SCHEMA", f"item[{idx}] must be an object"))
            continue
        for e in validate_queue_item(item, schema):
            errors.append(error(e["code"], f"item[{idx}]: {e['message']}"))
        qid = item.get("queue_id")
        if isinstance(qid, str):
            if qid in seen_ids:
                errors.append(error("HUMAN_QUEUE_DUPLICATE_ID", f"duplicate queue_id {qid!r}"))
            seen_ids.add(qid)
    loop_errors = loop_queue_violations(Path(loop_upload_path))
    errors.extend(loop_errors)
    return {
        "gate": "HUMAN_PUBLISH_QUEUE",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": {
            "queue_path": str(qp),
            "items": len(items),
            "loop_upload_queue": str(loop_upload_path),
            "manual_fields_in_loop_queue": len(loop_errors),
            "schema": "os/schemas/human_publish_queue_item.schema.json",
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate human publish queue and loop upload queue separation (S7).")
    parser.add_argument("--queue", default=str(QUEUE_PATH))
    parser.add_argument("--loop-upload-queue", default=str(LOOP_UPLOAD_QUEUE))
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    res = validate_human_publish_queue(queue_path=args.queue, loop_upload_path=args.loop_upload_queue)
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

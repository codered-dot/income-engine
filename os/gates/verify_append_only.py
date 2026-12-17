#!/usr/bin/env python3
"""Append-only SHA-chain verifier for decisions/ledger.jsonl and published_ledger.jsonl.

S4 protocol (authoritative):
- published_ledger.jsonl entries validate against
  os/schemas/published_ledger_entry.schema.json.
- Hash canonicalization is JCS-compatible deterministic canonical JSON:
  1. copy entry and omit 'entry_hash'
  2. recursively sort object keys in ascending ASCII/UTF-16 code-unit order
     while keeping array order intact
  3. serialize with zero whitespace; reject NaN/Infinity/undefined
  4. entry_hash = 'sha256:' + sha256_hex(utf8(canonical_string))
- os/state/ledger-anchor.json holds head_seq/head_entry_hash/line_count; any
  truncation, reorder, mutation, deletion or non-append diff fails closed.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))

from common import emit, error, read_json, sha256_text, validate_schema  # noqa: E402

GENESIS = "sha256:" + ("0" * 64)
DEFAULT_LEDGERS = [ROOT / "decisions" / "ledger.jsonl", ROOT / "published_ledger.jsonl"]
PUBLISHED_LEDGER_NAME = "published_ledger.jsonl"
PUBLISHED_LEDGER_SCHEMA = ROOT / "os" / "schemas" / "published_ledger_entry.schema.json"
ANCHOR_SCHEMA_VERSION = "2026.12.1"
LEDGER_CONCURRENCY_GROUP = "codered-ledger-main"


def _check_finite(value: Any, path: str = "$") -> None:
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        raise ValueError(f"JCS rejects non-finite number at {path}")
    if isinstance(value, dict):
        for k, v in value.items():
            if not isinstance(k, str):
                raise ValueError(f"JCS object key must be a string at {path}: {k!r}")
            _check_finite(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            _check_finite(v, f"{path}[{i}]")


def _utf16_sort_key(value: str) -> bytes:
    # UTF-16 code-unit order (big-endian bytes compare identically to code units).
    return value.encode("utf-16-be")


def jcs_sort(value: Any) -> Any:
    """Recursively sort object keys by UTF-16 code-unit order; keep array order."""
    if isinstance(value, dict):
        return {k: jcs_sort(value[k]) for k in sorted(value.keys(), key=_utf16_sort_key)}
    if isinstance(value, list):
        return [jcs_sort(v) for v in value]
    return value


def jcs_canonical_json(payload: Any) -> str:
    """JCS-compatible deterministic canonical JSON (zero whitespace)."""
    _check_finite(payload)
    canonical = jcs_sort(payload)
    return json.dumps(canonical, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def canonical_entry_hash(entry: dict[str, Any]) -> str:
    payload = {k: v for k, v in entry.items() if k != "entry_hash"}
    canon = jcs_canonical_json(payload)
    return "sha256:" + sha256_text(canon)


def _sanitize_schema(node: Any) -> Any:
    """Strip keywords unsupported by the stdlib validator (checked manually)."""
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            if k == "format" and not isinstance(v, dict):
                continue
            out[k] = _sanitize_schema(v)
        return out
    if isinstance(node, list):
        return [_sanitize_schema(v) for v in node]
    return node


def _is_published_ledger(path: Path) -> bool:
    return path.name == PUBLISHED_LEDGER_NAME


def _validate_published_entry(entry: dict[str, Any], *, schema: dict[str, Any] | None = None, idx: int | None = None) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    if schema is None:
        schema = read_json(PUBLISHED_LEDGER_SCHEMA)
    label = f"published_ledger entry {idx}" if idx is not None else "published_ledger entry"
    try:
        for msg in validate_schema(entry, _sanitize_schema(schema)):
            errors.append(error("PUBLISHED_LEDGER_SCHEMA", f"{label}: {msg}"))
    except Exception as exc:  # fail closed
        errors.append(error("PUBLISHED_LEDGER_SCHEMA", f"{label}: schema validation failed: {exc}"))
    clip_keys = entry.get("clip_keys")
    if isinstance(clip_keys, list) and len(clip_keys) != len(set(map(str, clip_keys))):
        errors.append(error("PUBLISHED_LEDGER_SCHEMA", f"{label}: clip_keys must have uniqueItems"))
    # URI/date-time format checks (format keyword is not handled by stdlib validator).
    url = entry.get("external_url")
    if isinstance(url, str) and not (url.startswith("https://") or url.startswith("http://")):
        errors.append(error("PUBLISHED_LEDGER_SCHEMA", f"{label}: external_url must be an http(s) URI"))
    ts = entry.get("published_at_utc")
    if isinstance(ts, str):
        from datetime import datetime
        raw = ts[:-1] + "+00:00" if ts.endswith("Z") else ts
        try:
            dt = datetime.fromisoformat(raw)
            if dt.tzinfo is None:
                raise ValueError("missing timezone")
        except Exception:
            errors.append(error("PUBLISHED_LEDGER_SCHEMA", f"{label}: published_at_utc must be an ISO-8601 date-time"))
    return errors


def validate_anchor_record(anchor: Any) -> list[dict[str, Any]]:
    """Validate the S4 single-record anchor schema (for published_ledger.jsonl)."""
    errors: list[dict[str, Any]] = []
    if not isinstance(anchor, dict):
        return [error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor must be a JSON object")]
    required = ("schema_version", "head_seq", "head_entry_hash", "head_git_commit_parent", "line_count", "total_clip_keys_retired", "updated_at_utc")
    for key in required:
        if key not in anchor:
            errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", f"anchor missing required field {key!r}"))
    if anchor.get("schema_version") != ANCHOR_SCHEMA_VERSION:
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", f"anchor schema_version {anchor.get('schema_version')!r} != {ANCHOR_SCHEMA_VERSION!r}"))
    head_seq = anchor.get("head_seq")
    if not isinstance(head_seq, int) or isinstance(head_seq, bool) or head_seq < 0:
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor head_seq must be an integer >= 0"))
    elif anchor.get("line_count") != head_seq:
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", f"anchor line_count {anchor.get('line_count')!r} != head_seq {head_seq}"))
    if not (isinstance(anchor.get("head_entry_hash"), str) and anchor["head_entry_hash"].startswith("sha256:") and len(anchor["head_entry_hash"]) == 71):
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor head_entry_hash must be sha256:<64hex>"))
    parent = anchor.get("head_git_commit_parent")
    if not (isinstance(parent, str) and len(parent) == 40 and all(c in "0123456789abcdef" for c in parent)):
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor head_git_commit_parent must be a 40-hex git sha"))
    retired = anchor.get("total_clip_keys_retired")
    if not isinstance(retired, int) or isinstance(retired, bool) or retired < 0:
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor total_clip_keys_retired must be an integer >= 0"))
    updated = anchor.get("updated_at_utc")
    if not isinstance(updated, str) or "T" not in updated:
        errors.append(error("APPEND_ONLY_ANCHOR_SCHEMA", "anchor updated_at_utc must be an ISO-8601 UTC timestamp"))
    return errors


def read_ledger_entries(path: str | Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    errors: list[dict[str, Any]] = []
    entries: list[dict[str, Any]] = []
    p = Path(path)
    if not p.exists():
        return [], [error("APPEND_ONLY_LEDGER_MISSING", f"ledger missing: {p}")]
    raw_lines = p.read_text(encoding="utf-8").splitlines()
    for lineno, raw in enumerate(raw_lines, 1):
        if not raw.strip():
            errors.append(error("APPEND_ONLY_BLANK_LINE", f"{p}:{lineno}: blank lines break the hash chain"))
            continue
        try:
            obj = json.loads(raw)
        except json.JSONDecodeError as exc:
            errors.append(error("APPEND_ONLY_INVALID_JSON", f"{p}:{lineno}: {exc}"))
            continue
        if not isinstance(obj, dict):
            errors.append(error("APPEND_ONLY_NOT_OBJECT", f"{p}:{lineno}: entry must be an object"))
            continue
        entries.append(obj)
    return entries, errors


def verify_ledger(path: str | Path, *, anchor: dict[str, Any] | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(path)
    entries, errors = read_ledger_entries(p)
    if errors:
        return {"path": str(p), "entries": len(entries), "head": None}, errors
    is_published = _is_published_ledger(p)
    schema = read_json(PUBLISHED_LEDGER_SCHEMA) if is_published else None
    prev = GENESIS
    for idx, entry in enumerate(entries, 1):
        expected_seq = idx
        if entry.get("seq") != expected_seq:
            errors.append(error("APPEND_ONLY_SEQ_BREAK", f"{p}: entry {idx}: seq={entry.get('seq')!r}, expected {expected_seq}"))
        if entry.get("prev_hash") != prev:
            errors.append(error("APPEND_ONLY_CHAIN_BREAK", f"{p}: entry {idx}: prev_hash does not match previous entry_hash"))
        try:
            computed = canonical_entry_hash(entry)
        except Exception as exc:
            errors.append(error("APPEND_ONLY_HASH_INVALID", f"{p}: entry {idx}: {exc}"))
            computed = None
        declared = entry.get("entry_hash")
        if computed is not None and declared != computed:
            errors.append(error("APPEND_ONLY_HASH_MISMATCH", f"{p}: entry {idx}: entry_hash does not match content"))
        if is_published:
            errors.extend(_validate_published_entry(entry, schema=schema, idx=idx))
        if "delete" in str(entry.get("action", "")).lower() or entry.get("verb") == "DELETE":
            errors.append(error("HARD_NO_DELETE_VIOLATION", f"{p}: entry {idx}: destructive delete entry is forbidden"))
        prev = declared if isinstance(declared, str) else (computed or prev)
    head = prev
    summary = {"path": str(p), "entries": len(entries), "head": head}
    if anchor is not None and is_published:
        if isinstance(anchor, dict) and "head_entry_hash" in anchor:
            anchor_errors = validate_anchor_record(anchor)
            errors.extend(anchor_errors)
            if not anchor_errors:
                head_seq = int(anchor["head_seq"])
                if len(entries) < head_seq:
                    errors.append(error("APPEND_ONLY_TRUNCATED", f"{p}: {len(entries)} entries but anchor expects {anchor.get('head_seq')}", {"anchor": anchor, "actual": len(entries)}))
                elif len(entries) != head_seq:
                    errors.append(error("APPEND_ONLY_ANCHOR_COUNT_MISMATCH", f"{p}: {len(entries)} entries != anchor head_seq {anchor.get('head_seq')}"))
                expected_head = anchor["head_entry_hash"]
                if head_seq == 0:
                    actual_head = GENESIS
                else:
                    actual_head = entries[head_seq - 1].get("entry_hash") if len(entries) >= head_seq else None
                if actual_head != expected_head or (head_seq == len(entries) and head != expected_head):
                    errors.append(error("APPEND_ONLY_HEAD_MISMATCH", f"{p}: head {actual_head} != anchor {expected_head}"))
        elif isinstance(anchor, dict):
            # Backward-compatible per-ledger mapping anchor (legacy).
            rel = None
            try:
                rel = str(p.resolve().relative_to(ROOT))
            except Exception:
                rel = None
            expected = anchor.get(str(p)) or (anchor.get(rel) if rel else None) or anchor.get(p.name)
            if expected is None:
                errors.append(error("APPEND_ONLY_ANCHOR_MISSING", f"{p}: no anchor record for ledger"))
            else:
                if expected.get("count") != len(entries):
                    errors.append(error("APPEND_ONLY_TRUNCATED", f"{p}: {len(entries)} entries but anchor expects {expected.get('count')}", {"anchor": expected, "actual": len(entries)}))
                if expected.get("head") != head:
                    errors.append(error("APPEND_ONLY_HEAD_MISMATCH", f"{p}: head {head} != anchor {expected.get('head')}"))
    return summary, errors


def verify_anchor_advance(ledger_path: str | Path, old_anchor: dict[str, Any], new_anchor: dict[str, Any]) -> list[dict[str, Any]]:
    """Rule 4: new_head_seq >= old_head_seq AND old head line still matches old hash."""
    errors: list[dict[str, Any]] = []
    errors.extend(error("APPEND_ONLY_ANCHOR_SCHEMA", f"old: {e['message']}") for e in validate_anchor_record(old_anchor))
    errors.extend(error("APPEND_ONLY_ANCHOR_SCHEMA", f"new: {e['message']}") for e in validate_anchor_record(new_anchor))
    if errors:
        return errors
    if int(new_anchor["head_seq"]) < int(old_anchor["head_seq"]):
        errors.append(error("APPEND_ONLY_ANCHOR_REGRESSION", f"new head_seq {new_anchor['head_seq']} < old {old_anchor['head_seq']}"))
    entries, read_errors = read_ledger_entries(ledger_path)
    errors.extend(read_errors)
    old_seq = int(old_anchor["head_seq"])
    if old_seq > 0:
        if len(entries) < old_seq:
            errors.append(error("APPEND_ONLY_TRUNCATED", f"ledger has {len(entries)} lines; old anchor head_seq {old_seq} line missing"))
        elif entries[old_seq - 1].get("entry_hash") != old_anchor["head_entry_hash"]:
            errors.append(error("APPEND_ONLY_HISTORY_MUTATED", f"line {old_seq} entry_hash no longer equals old anchor head_entry_hash"))
    return errors


def verify_git_append_only(repo_root: str | Path = ROOT, *, base_ref: str = "origin/main", ledger_rel: str = "published_ledger.jsonl") -> dict[str, Any]:
    """Rule 2: git diff base_ref -- published_ledger.jsonl must have 0 '-' lines."""
    errors: list[dict[str, Any]] = []
    cmd = ["git", "-C", str(repo_root), "diff", "--no-color", "--unified=0", base_ref, "--", ledger_rel]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    except Exception as exc:
        return {"ok": False, "errors": [error("APPEND_ONLY_GIT_DIFF_FAILED", str(exc))], "removed_lines": None}
    if proc.returncode != 0:
        return {"ok": False, "errors": [error("APPEND_ONLY_GIT_DIFF_FAILED", (proc.stderr or proc.stdout).strip()[:300])], "removed_lines": None}
    removed: list[str] = []
    for line in proc.stdout.splitlines():
        if line.startswith("---"):
            continue
        if line.startswith("-"):
            removed.append(line)
    if removed:
        errors.append(error("APPEND_ONLY_HISTORY_DELETED", f"git diff {base_ref} -- {ledger_rel} deletes/modifies {len(removed)} line(s); append-only forbids rewriting history"))
    return {"ok": len(errors) == 0, "errors": errors, "removed_lines": removed}


def verify_default_ledgers(*, base: Path = ROOT, depth: int = 2) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    for path in (base / "decisions" / "ledger.jsonl", base / "published_ledger.jsonl"):
        _, errs = verify_ledger(path)
        errors.extend(errs)
    return errors


def verify_against_baseline(path: str | Path, baseline_path: str | Path) -> list[dict[str, Any]]:
    """Compare current ledger to a pinned baseline; the baseline must be a prefix."""
    baseline_entries, base_errs = read_ledger_entries(baseline_path)
    current_entries, cur_errs = read_ledger_entries(path)
    errors = base_errs + cur_errs
    if errors:
        return errors
    if len(current_entries) < len(baseline_entries):
        errors.append(error("APPEND_ONLY_TRUNCATED", f"{path}: current entries {len(current_entries)} < baseline {len(baseline_entries)}"))
        return errors
    for idx, old in enumerate(baseline_entries):
        if current_entries[idx] != old:
            errors.append(error("APPEND_ONLY_HISTORY_MUTATED", f"{path}: entry {idx + 1} differs from the pinned baseline"))
            break
    return errors


def append_entry(path: str | Path, payload: dict[str, Any]) -> dict[str, Any]:
    """Append one immutable hash-chained entry. Never rewrites prior lines."""
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    entries, errors = read_ledger_entries(p) if p.exists() else ([], [])
    if errors:
        raise ValueError(f"refusing to append to broken ledger: {errors[0]['message']}")
    prev = entries[-1].get("entry_hash") if entries else GENESIS
    entry = copy.deepcopy(dict(payload))
    entry.pop("entry_hash", None)
    entry["seq"] = len(entries) + 1
    entry["prev_hash"] = prev
    entry["entry_hash"] = canonical_entry_hash(entry)
    if _is_published_ledger(p):
        schema_errors = _validate_published_entry(entry, idx=entry["seq"])
        if schema_errors:
            raise ValueError("refusing to append invalid published ledger entry: " + "; ".join(e["message"] for e in schema_errors))
    line = json.dumps(jcs_sort(entry), ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    with open(p, "a", encoding="utf-8") as fh:
        fh.write(line + "\n")
        fh.flush()
    return entry


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify append-only hash-chained ledgers (JCS + schema + anchor).")
    parser.add_argument("--ledger", action="append", default=None, help="ledger path (repeatable)")
    parser.add_argument("--baseline", default=None, help="pinned prefix baseline ledger path")
    parser.add_argument("--anchor", default=None, help="JSON anchor file (os/state/ledger-anchor.json)")
    parser.add_argument("--git-diff-base", default=None, help="git ref (e.g. origin/main) to check published_ledger.jsonl deletions")
    parser.add_argument("--git-root", default=str(ROOT), help="repo root for --git-diff-base")
    parser.add_argument("--previous-anchor", default=None, help="old anchor JSON to check new_head_seq >= old_head_seq")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    ledgers = [Path(x) for x in args.ledger] if args.ledger else [
        ROOT / "decisions" / "ledger.jsonl",
        ROOT / "published_ledger.jsonl",
    ]
    anchor_data = None
    errors: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []
    if args.anchor:
        try:
            anchor_data = read_json(args.anchor)
        except Exception as exc:
            errors.append(error("APPEND_ONLY_ANCHOR_READ_FAILED", str(exc)))
    for path in ledgers:
        summary, errs = verify_ledger(path, anchor=anchor_data)
        summaries.append(summary)
        errors.extend(errs)
        if args.baseline:
            errors.extend(verify_against_baseline(path, args.baseline))
    evidence: dict[str, Any] = {"ledgers": summaries, "anchor": args.anchor}
    if args.git_diff_base:
        diff = verify_git_append_only(args.git_root, base_ref=args.git_diff_base, ledger_rel=PUBLISHED_LEDGER_NAME)
        evidence["git_diff"] = {"base_ref": args.git_diff_base, "removed_lines": len(diff.get("removed_lines") or []), "ok": diff["ok"]}
        errors.extend(diff["errors"])
    if args.previous_anchor and anchor_data is not None:
        try:
            old_anchor = read_json(args.previous_anchor)
            errors.extend(verify_anchor_advance(ROOT / PUBLISHED_LEDGER_NAME, old_anchor, anchor_data))
        except Exception as exc:
            errors.append(error("APPEND_ONLY_PREVIOUS_ANCHOR_READ_FAILED", str(exc)))
    res = {
        "gate": "G4_APPEND_ONLY_AUDIT",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": evidence,
    }
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

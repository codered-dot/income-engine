#!/usr/bin/env python3
"""Append-only SHA-chain verifier for decisions/ledger.jsonl and published_ledger.jsonl.

Any truncation, reorder, mutation or deletion of a line breaks the hash chain
and fails closed. An optional anchor file catches truncation of the tail.
"""
from __future__ import annotations

import argparse
import json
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

from common import emit, error, read_json, sha256_text  # noqa: E402

GENESIS = "sha256:" + ("0" * 64)
DEFAULT_LEDGERS = [ROOT / "decisions" / "ledger.jsonl", ROOT / "published_ledger.jsonl"]


def canonical_entry_hash(entry: dict[str, Any]) -> str:
    payload = {k: v for k, v in entry.items() if k != "entry_hash"}
    canon = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "sha256:" + sha256_text(canon)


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
    prev = GENESIS
    for idx, entry in enumerate(entries, 1):
        expected_seq = idx
        if entry.get("seq") != expected_seq:
            errors.append(error("APPEND_ONLY_SEQ_BREAK", f"{p}: entry {idx}: seq={entry.get('seq')!r}, expected {expected_seq}"))
        if entry.get("prev_hash") != prev:
            errors.append(error("APPEND_ONLY_CHAIN_BREAK", f"{p}: entry {idx}: prev_hash does not match previous entry_hash"))
        declared = entry.get("entry_hash")
        computed = canonical_entry_hash(entry)
        if declared != computed:
            errors.append(error("APPEND_ONLY_HASH_MISMATCH", f"{p}: entry {idx}: entry_hash does not match content"))
        if "delete" in str(entry.get("action", "")).lower() or entry.get("verb") == "DELETE":
            errors.append(error("HARD_NO_DELETE_VIOLATION", f"{p}: entry {idx}: destructive delete entry is forbidden"))
        prev = declared if isinstance(declared, str) else computed
    head = prev
    summary = {"path": str(p), "entries": len(entries), "head": head}
    if anchor is not None:
        # Anchor keys can be absolute, relative to repo or basename.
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
    entry = dict(payload)
    entry.pop("entry_hash", None)
    entry["seq"] = len(entries) + 1
    entry["prev_hash"] = prev
    entry["entry_hash"] = canonical_entry_hash(entry)
    with open(p, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, sort_keys=True, ensure_ascii=False) + "\n")
        fh.flush()
    return entry


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify append-only hash-chained ledgers.")
    parser.add_argument("--ledger", action="append", default=None, help="ledger path (repeatable)")
    parser.add_argument("--baseline", default=None, help="pinned prefix baseline ledger path")
    parser.add_argument("--anchor", default=None, help="JSON anchor file with count/head per ledger")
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
    res = {
        "gate": "G4_APPEND_ONLY_AUDIT",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": {"ledgers": summaries, "anchor": args.anchor},
    }
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""PROVENANCE_REGISTRY.jsonl validator + clip provenance audit.

Authoritative schema: os/schemas/provenance_registry.schema.json (S3).
- 100% license URL/capture hash verified against PROVENANCE_REGISTRY.jsonl
- music_prob < 0.05 and speech_prob < 0.05
- Allowed bases: studio_capture / CC-BY / CC-BY-SA / CC0 /
  publisher_commercial_clearance with commercial_use_allowed, derivatives_allowed
  and license_scope_verified all true.
- Unregistered URLs or unverifiable rips fail closed. Credited Twitch highlights
  (e.g. the 88 rob-run Twitch clips) stay REJECTED unless an explicit verified
  CC0/CC-BY/CC-BY-SA, own studio_capture or signed clearance exists in the
  authoritative registry.
"""
from __future__ import annotations

import argparse
import json
import re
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

from common import emit, error, is_number, is_sha256, read_json, result, validate_schema  # noqa: E402

REGISTRY_PATH = ROOT / "PROVENANCE_REGISTRY.jsonl"
REGISTRY_SCHEMA = ROOT / "os" / "schemas" / "provenance_registry.schema.json"

ALLOWED_BASES = (
    "studio_capture",
    "CC-BY",
    "CC-BY-SA",
    "CC0",
    "publisher_commercial_clearance",
)
ALLOWED_ORIGINS = (
    "studio_local",
    "youtube_cc",
    "wikimedia",
    "internet_archive",
    "peertube",
    "twitch_cc_verified",
    "publisher_press_kit",
)
MUSIC_SPEECH_MAX = 0.05  # strict upper bound: prob < 0.05
REGISTRY_SCHEMA_VERSION = "2026.12.1"
ROB_RUN_88_TWITCH_CLIPS_VERDICT = "MUST_STAY_REJECTED"
TWITCH_CREDIT_ONLY_MARKERS = {"credited-highlight", "credited_highlight", "twitch_credited", "streamer_credit_only"}


def _sanitize_schema(node: Any) -> Any:
    """Drop JSON Schema 'format' keywords (unsupported by the stdlib validator).

    URI and date-time formats are checked explicitly in _format_errors().
    """
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            if k == "format" and isinstance(v, str):
                continue
            out[k] = _sanitize_schema(v)
        return out
    if isinstance(node, list):
        return [_sanitize_schema(v) for v in node]
    return node


def _is_uri(value: Any) -> bool:
    if not isinstance(value, str) or not value or any(ch.isspace() for ch in value):
        return False
    parsed = urlparse(value)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def _is_datetime(value: Any) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    raw = value.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return False
    return dt.tzinfo is not None


def _format_errors(entry: dict[str, Any], prefix: str) -> list[dict[str, Any]]:
    errs: list[dict[str, Any]] = []
    for field in ("source_url", "license_url", "evidence_url"):
        val = entry.get(field)
        if isinstance(val, str) and not _is_uri(val):
            errs.append(error("PROVENANCE_REGISTRY_URI_INVALID", f"{prefix}.{field} must be an http(s) URI"))
    ts = entry.get("registered_at_utc")
    if isinstance(ts, str) and not _is_datetime(ts):
        errs.append(error("PROVENANCE_REGISTRY_TIME_INVALID", f"{prefix}.registered_at_utc must be ISO-8601 with timezone"))
    return errs


def load_entries(path: str | Path) -> list[dict[str, Any]]:
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"registry missing: {p}")
    entries: list[dict[str, Any]] = []
    for lineno, raw in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"registry line {lineno}: invalid JSON: {exc}") from exc
        if not isinstance(obj, dict):
            raise ValueError(f"registry line {lineno}: entry must be a JSON object")
        entries.append(obj)
    return entries


def validate_registry_entries(entries: list[dict[str, Any]], schema: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Validate every registry entry and uniqueness. Returns error list."""
    errors: list[dict[str, Any]] = []
    if schema is None:
        schema = read_json(REGISTRY_SCHEMA)
    clean_schema = _sanitize_schema(schema)
    if not isinstance(entries, list) or not entries:
        errors.append(error("PROVENANCE_REGISTRY_EMPTY", "registry has no entries; every clip needs a provenance entry"))
        return errors
    seen_keys: dict[str, int] = {}
    seen_hashes: dict[str, int] = {}
    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(error("PROVENANCE_REGISTRY_RECORD_INVALID", f"entry[{idx}] must be a JSON object"))
            continue
        schema_errors = validate_schema(entry, clean_schema, path=f"entry[{idx}]")
        for msg in schema_errors:
            errors.append(error("PROVENANCE_REGISTRY_SCHEMA", msg))
        for e in _format_errors(entry, f"entry[{idx}]"):
            errors.append(e)
        key = entry.get("clip_key")
        h = entry.get("capture_sha256")
        if isinstance(key, str):
            if key in seen_keys:
                errors.append(error("PROVENANCE_REGISTRY_DUPLICATE_KEY", f"duplicate clip_key {key!r} at entries {seen_keys[key]} and {idx}"))
            seen_keys[key] = idx
        if isinstance(h, str):
            if h in seen_hashes:
                errors.append(error("PROVENANCE_REGISTRY_DUPLICATE_HASH", f"duplicate capture_sha256 {h[:12]}... at entries {seen_hashes[h]} and {idx}"))
            seen_hashes[h] = idx
        basis = entry.get("license_basis")
        if isinstance(basis, str) and basis not in ALLOWED_BASES:
            errors.append(error("PROVENANCE_REGISTRY_BASIS_INVALID", f"entry[{idx}] {key}: basis {basis!r} not in {list(ALLOWED_BASES)}"))
        origin = entry.get("origin_platform")
        if isinstance(origin, str) and origin not in ALLOWED_ORIGINS:
            errors.append(error("PROVENANCE_REGISTRY_ORIGIN_INVALID", f"entry[{idx}] {key}: origin_platform {origin!r} not in {list(ALLOWED_ORIGINS)}"))
        if entry.get("commercial_use_allowed") is not True or entry.get("derivatives_allowed") is not True:
            errors.append(error("PROVENANCE_REGISTRY_RIGHTS_INCOMPLETE", f"entry[{idx}] {key}: commercial_use_allowed and derivatives_allowed must both be true"))
        if entry.get("license_scope_verified") is not True:
            errors.append(error("PROVENANCE_REGISTRY_SCOPE_UNVERIFIED", f"entry[{idx}] {key}: license_scope_verified must be true"))
        attribution = entry.get("attribution")
        if not (isinstance(attribution, str) and len(attribution.strip()) >= 3):
            errors.append(error("PROVENANCE_REGISTRY_ATTRIBUTION", f"entry[{idx}] {key}: attribution min length 3 is required"))
    return errors


def load_registry(path: str | Path = REGISTRY_PATH, entries: list[dict[str, Any]] | None = None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if entries is not None:
        return entries, validate_registry_entries(entries)
    try:
        loaded = load_entries(path)
    except Exception as exc:  # fail closed
        return [], [error("PROVENANCE_REGISTRY_READ_FAILED", str(exc))]
    return loaded, validate_registry_entries(loaded)


def validate_clips(artifact: dict[str, Any], *, registry_path: str | Path | None = None, registry_entries: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Validate an artifact payload against the provenance registry."""
    errors: list[dict[str, Any]] = []
    if not isinstance(artifact, dict):
        return [error("CLIP_PROVENANCE_ARTIFACT_INVALID", "artifact must be a JSON object")]
    clips = artifact.get("clips")
    if not isinstance(clips, list) or not clips:
        return [error("CLIP_PROVENANCE_NO_CLIPS", "artifact.clips must be a non-empty list")]
    reg_path = registry_path or artifact.get("registry_path") or REGISTRY_PATH
    entries, reg_errors = load_registry(reg_path, registry_entries)
    if reg_errors:
        errors.extend(reg_errors)
        return errors
    by_key = {e.get("clip_key"): e for e in entries if isinstance(e, dict)}
    by_hash = {e.get("capture_sha256"): e for e in entries if isinstance(e, dict)}
    for idx, clip in enumerate(clips):
        if not isinstance(clip, dict):
            errors.append(error("CLIP_PROVENANCE_CLIP_INVALID", f"clip[{idx}] must be an object"))
            continue
        key = clip.get("clip_key") or clip.get("key") or f"clip[{idx}]"
        capture_sha = clip.get("capture_sha256")
        license_url = clip.get("license_url")
        if not is_sha256(capture_sha):
            errors.append(error("PROVENANCE_HASH_MISSING", f"{key}: capture_sha256 must be 64 lowercase hex"))
            continue
        marker_values = {
            str(clip.get("source_license", "")).strip().lower(),
            str(clip.get("license_basis", "")).strip().lower(),
            str(clip.get("provenance_status", "")).strip().lower(),
        }
        if clip.get("streamer_credit_only") is True or marker_values & TWITCH_CREDIT_ONLY_MARKERS:
            errors.append(error(
                "PROVENANCE_TWITCH_CREDIT_REJECTED",
                f"{key}: credited Twitch highlight has no verifiable licence (rob-run 88 Twitch clips MUST_STAY_REJECTED)",
            ))
        entry = by_hash.get(capture_sha)
        if entry is None and isinstance(clip.get("clip_key"), str):
            entry = by_key.get(clip["clip_key"])
        if entry is None:
            errors.append(error("PROVENANCE_CLIP_UNREGISTERED", f"{key}: capture hash not found in PROVENANCE_REGISTRY.jsonl", {"capture_sha256": capture_sha}))
            continue
        if entry.get("capture_sha256") != capture_sha:
            errors.append(error("PROVENANCE_HASH_MISMATCH", f"{key}: registered capture hash does not match clip hash", {"registered": entry.get("capture_sha256"), "clip": capture_sha}))
        if isinstance(clip.get("clip_key"), str) and entry.get("clip_key") != clip["clip_key"]:
            errors.append(error("PROVENANCE_CLIP_KEY_MISMATCH", f"{key}: clip_key does not match registered clip_key {entry.get('clip_key')!r}"))
        if not (isinstance(license_url, str) and license_url == entry.get("license_url")):
            errors.append(error("PROVENANCE_LICENSE_URL_MISMATCH", f"{key}: clip license_url does not match registry license_url", {"registered": entry.get("license_url"), "clip": license_url}))
        if entry.get("license_basis") not in ALLOWED_BASES:
            errors.append(error("PROVENANCE_BASIS_INVALID", f"{key}: registry basis {entry.get('license_basis')!r} is not allowed"))
        if entry.get("license_scope_verified") is not True or entry.get("commercial_use_allowed") is not True or entry.get("derivatives_allowed") is not True:
            errors.append(error("PROVENANCE_RIGHTS_NOT_VERIFIED", f"{key}: registry rights flags are not all verified true"))
        music_prob = clip.get("music_prob")
        speech_prob = clip.get("speech_prob")
        if not is_number(music_prob):
            errors.append(error("CLIP_PROVENANCE_MUSIC_PROB_MISSING", f"{key}: music_prob is required"))
        elif not (0.0 <= float(music_prob) < MUSIC_SPEECH_MAX):
            errors.append(error("CLIP_PROVENANCE_MUSIC_PROB_HIGH", f"{key}: music_prob {music_prob} is not < {MUSIC_SPEECH_MAX}", {"music_prob": music_prob}))
        if not is_number(speech_prob):
            errors.append(error("CLIP_PROVENANCE_SPEECH_PROB_MISSING", f"{key}: speech_prob is required"))
        elif not (0.0 <= float(speech_prob) < MUSIC_SPEECH_MAX):
            errors.append(error("CLIP_PROVENANCE_SPEECH_PROB_HIGH", f"{key}: speech_prob {speech_prob} is not < {MUSIC_SPEECH_MAX}", {"speech_prob": speech_prob}))
    return errors


def audit(artifact: dict[str, Any], *, registry_path: str | Path | None = None, registry_entries: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    errors = validate_clips(artifact, registry_path=registry_path, registry_entries=registry_entries)
    reg_path = registry_path or (artifact.get("registry_path") if isinstance(artifact, dict) else None) or REGISTRY_PATH
    entries, _ = load_registry(reg_path, registry_entries)
    clips = artifact.get("clips") if isinstance(artifact, dict) and isinstance(artifact.get("clips"), list) else []
    return {
        "skill": "video.clip-provenance-audit",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": {
            "registry_path": str(reg_path),
            "registry_schema_version": REGISTRY_SCHEMA_VERSION,
            "registry_entries": len(entries),
            "clips_checked": len(clips),
            "clips_provenance_matched_pct": 100.0 if len(errors) == 0 else 0.0,
            "music_prob_max": MUSIC_SPEECH_MAX,
            "speech_prob_max": MUSIC_SPEECH_MAX,
            "rob_run_88_twitch_clips_verdict": ROB_RUN_88_TWITCH_CLIPS_VERDICT,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate PROVENANCE_REGISTRY.jsonl and clip provenance.")
    parser.add_argument("--registry", default=None, help="path to PROVENANCE_REGISTRY.jsonl")
    parser.add_argument("--artifact", default=None, help="clip artifact JSON (clips[])")
    parser.add_argument("--validate-registry", action="store_true", help="validate the registry file only")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    registry = Path(args.registry) if args.registry else REGISTRY_PATH
    if args.artifact:
        try:
            artifact = read_json(args.artifact)
        except Exception as exc:
            emit(result("video.clip-provenance-audit", [error("CLIP_PROVENANCE_ARTIFACT_READ_FAILED", str(exc))]), args.out)
            return 1
        res = audit(artifact, registry_path=registry)
        emit(res, args.out)
        return 0 if res["ok"] else 1
    entries, errors = load_registry(registry)
    emit({
        "skill": "video.clip-provenance-audit",
        "validator": "PROVENANCE_REGISTRY.jsonl",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": {
            "registry_path": str(registry),
            "entries": len(entries),
            "registry_schema_version": REGISTRY_SCHEMA_VERSION,
            "rob_run_88_twitch_clips_verdict": ROB_RUN_88_TWITCH_CLIPS_VERDICT,
        },
    }, args.out)
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())

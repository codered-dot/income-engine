"""Deterministic verifiers for the 10 blueprint VIDEO skills.

Every bar is fail-closed and taken from
plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md section B1 and the supplement.
"""
from __future__ import annotations

import json
import math
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os") not in sys.path:
    sys.path.insert(0, str(ROOT / "os"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "agents" / "video" / "publishers") not in sys.path:
    sys.path.insert(0, str(ROOT / "agents" / "video" / "publishers"))

from verify_append_only import GENESIS, read_ledger_entries, verify_ledger  # noqa: E402
from verify_provenance import audit as provenance_audit  # noqa: E402
from common import error, is_number, read_json, result, validate_schema  # noqa: E402

SKILL_IDS = [
    "video.trend-radar-ingest",
    "video.clip-provenance-audit",
    "video.moment-signal-extractor",
    "video.hook-3s-choreographer",
    "video.tactical-caption-renderer",
    "video.foley-sfx-mastering",
    "video.kinetic-edit-assembler",
    "video.anti-template-mutator",
    "video.platform-packager-5x",
    "video.multi-platform-publisher",
]

SKILL_SCHEMAS = {
    "video.trend-radar-ingest": "trend_radar.schema.json",
    "video.clip-provenance-audit": "clip_provenance.schema.json",
    "video.moment-signal-extractor": "moment.schema.json",
    "video.hook-3s-choreographer": "hook.schema.json",
    "video.tactical-caption-renderer": "caption.schema.json",
    "video.foley-sfx-mastering": "foley.schema.json",
    "video.kinetic-edit-assembler": "kinetic.schema.json",
    "video.anti-template-mutator": "anti_template.schema.json",
    "video.platform-packager-5x": "packager.schema.json",
    "video.multi-platform-publisher": "publisher.schema.json",
}

PLATFORMS = ("youtube", "tiktok", "dailymotion", "odysee", "rumble")
HOOK_BANNED_PHRASES = ("wait for it", "watch till the end", "insane clip")
MAX_STRUCTURAL_COSINE = 0.78
MIN_PHASH_HAMMING = 12
MAX_TITLE_JACCARD = 0.35
CAPTION_CONTRAST_MIN = 7.0
CAPTION_SYNC_MS_MAX = 60.0
LUFS_TARGET = -14.0
LUFS_TOLERANCE = 0.5
TRUE_PEAK_MAX = -1.0
VMAF_MIN = 88.0
ACTION_DENSITY_MIN = 0.75
SHORT_DEAD_AIR_MAX = 1.5
HOOK_DELTA_MS_MAX = 350.0
HOOK_TEXT_MAX_WORDS = 7
TREND_MIN_SOURCES = 4
TREND_FRESH_HOURS = 6.0
TREND_VELOCITY_Z_MIN = 1.8
TREND_BASELINE_DAYS_MIN = 14
MUSIC_SPEECH_MAX = 0.05


def parse_iso(ts: Any) -> datetime:
    if not isinstance(ts, str) or not ts.strip():
        raise ValueError("timestamp must be an ISO-8601 string")
    raw = ts.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    dt = datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        raise ValueError("timestamp must include a timezone")
    return dt.astimezone(timezone.utc)


def _schema(skill: str) -> dict[str, Any]:
    return read_json(ROOT / "os" / "schemas" / SKILL_SCHEMAS[skill])


def verify_skill(skill: str, artifact: Any, *, now: datetime | None = None, **opts: Any) -> dict[str, Any]:
    if skill not in SKILL_IDS:
        return result(str(skill), [error("SKILL_ID_UNKNOWN", f"unknown skill id {skill!r}")])
    schema_errors = validate_schema(artifact, _schema(skill))
    if schema_errors:
        return result(skill, [error("SKILL_SCHEMA_INVALID", msg) for msg in schema_errors], {"schema": SKILL_SCHEMAS[skill]})
    fn = {
        "video.trend-radar-ingest": _check_trend,
        "video.clip-provenance-audit": _check_provenance,
        "video.moment-signal-extractor": _check_moment,
        "video.hook-3s-choreographer": _check_hook,
        "video.tactical-caption-renderer": _check_caption,
        "video.foley-sfx-mastering": _check_foley,
        "video.kinetic-edit-assembler": _check_kinetic,
        "video.anti-template-mutator": _check_anti_template,
        "video.platform-packager-5x": _check_packager,
        "video.multi-platform-publisher": _check_publisher,
    }[skill]
    try:
        return fn(skill, artifact, now=now, **opts)
    except Exception as exc:  # fail closed
        return result(skill, [error("SKILL_GATE_CRASHED", f"{type(exc).__name__}: {exc}")], {})


# 1. video.trend-radar-ingest
def _check_trend(skill: str, a: dict[str, Any], *, now: datetime | None = None, **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    try:
        checked = parse_iso(a["checked_at_utc"])
    except Exception as exc:
        return result(skill, [error("TREND_CHECKED_AT_INVALID", str(exc))], {})
    if now is not None and abs((now - checked).total_seconds()) > 6 * 3600:
        errors.append(error("TREND_SNAPSHOT_STALE", "checked_at_utc is more than 6h away from now"))
    fresh_sources: list[str] = []
    source_evidence: list[dict[str, Any]] = []
    day_start = checked.replace(hour=0, minute=0, second=0, microsecond=0)
    for idx, src in enumerate(a["sources"]):
        name = src["name"]
        if src.get("free") is not True:
            errors.append(error("TREND_SOURCE_NOT_FREE", f"source {name!r} is not free"))
        fetchers = src.get("fetched_at_utc")
        try:
            fetched = parse_iso(fetchers)
        except Exception as exc:
            errors.append(error("TREND_SOURCE_TIME_INVALID", f"source {name!r}: {exc}"))
            continue
        age = (checked - fetched).total_seconds()
        if age < -60:
            errors.append(error("TREND_SOURCE_TIME_FUTURE", f"source {name!r} fetched after checked_at_utc"))
        if age >= TREND_FRESH_HOURS * 3600:
            errors.append(error("TREND_SOURCE_STALE", f"source {name!r} age {age / 3600:.2f}h >= {TREND_FRESH_HOURS}h"))
        in_day = day_start <= fetched < day_start + timedelta(days=1)
        if src.get("free") is True and age < 24 * 3600 and in_day:
            if name not in fresh_sources:
                fresh_sources.append(name)
        source_evidence.append({"name": name, "age_hours": round(age / 3600, 3), "in_day": in_day})
    if len(fresh_sources) < TREND_MIN_SOURCES:
        errors.append(error("TREND_SOURCES_TOO_FEW", f"{len(fresh_sources)} free sources in the day, need >= {TREND_MIN_SOURCES}", {"sources": fresh_sources}))
    for idx, topic in enumerate(a["topics"]):
        if float(topic["velocity_z"]) < TREND_VELOCITY_Z_MIN:
            errors.append(error("TREND_VELOCITY_LOW", f"topic[{idx}] {topic['topic']!r}: velocity_z {topic['velocity_z']} < {TREND_VELOCITY_Z_MIN}"))
        if int(topic["baseline_days"]) < TREND_BASELINE_DAYS_MIN:
            errors.append(error("TREND_BASELINE_SHORT", f"topic[{idx}] {topic['topic']!r}: baseline_days {topic['baseline_days']} < {TREND_BASELINE_DAYS_MIN}"))
    return result(skill, errors, {
        "checked_at_utc": a["checked_at_utc"],
        "free_sources_in_day": len(fresh_sources),
        "sources": source_evidence,
        "freshness_limit_hours": TREND_FRESH_HOURS,
        "velocity_z_min": TREND_VELOCITY_Z_MIN,
        "baseline_days_min": TREND_BASELINE_DAYS_MIN,
    })


# 2. video.clip-provenance-audit
def _check_provenance(skill: str, a: dict[str, Any], *, registry_path: str | Path | None = None, registry_entries: list[dict[str, Any]] | None = None, **_: Any) -> dict[str, Any]:
    res = provenance_audit(a, registry_path=registry_path, registry_entries=registry_entries)
    return {"skill": skill, "ok": res["ok"], "errors": res["errors"], "evidence": res["evidence"]}


# 3. video.moment-signal-extractor
def _check_moment(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    kind = a["kind"]
    peaks = a["peaks"]
    for idx, p in enumerate(peaks):
        if p["end_sec"] <= p["start_sec"]:
            errors.append(error("MOMENT_PEAK_RANGE_INVALID", f"peak[{idx}] end {p['end_sec']} <= start {p['start_sec']}"))
        if float(p["action_density"]) < ACTION_DENSITY_MIN:
            errors.append(error("MOMENT_ACTION_DENSITY_LOW", f"peak[{idx}] action_density {p['action_density']} < {ACTION_DENSITY_MIN}"))
    dead_max = 0.0
    for idx, seg in enumerate(a["dead_air_segments"]):
        if seg["end_sec"] <= seg["start_sec"]:
            errors.append(error("MOMENT_DEAD_AIR_RANGE_INVALID", f"dead_air[{idx}] end <= start"))
            continue
        dur = float(seg["end_sec"]) - float(seg["start_sec"])
        dead_max = max(dead_max, dur)
        if kind == "short" and dur > SHORT_DEAD_AIR_MAX:
            errors.append(error("MOMENT_DEAD_AIR", f"dead_air[{idx}] lasts {dur:.2f}s > {SHORT_DEAD_AIR_MAX}s inside Shorts", {"duration_sec": dur}))
    return result(skill, errors, {
        "kind": kind,
        "peaks": len(peaks),
        "min_action_density": min(float(p["action_density"]) for p in peaks),
        "action_density_min": ACTION_DENSITY_MIN,
        "max_dead_air_sec": round(dead_max, 3),
        "short_dead_air_max_sec": SHORT_DEAD_AIR_MAX,
    })


# 4. video.hook-3s-choreographer
def _check_hook(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    if float(a["first_motion_delta_ms"]) > HOOK_DELTA_MS_MAX:
        errors.append(error("HOOK_DELTA_TOO_SLOW", f"first motion/luminance delta {a['first_motion_delta_ms']}ms > {HOOK_DELTA_MS_MAX}ms"))
    words = [w for w in re.split(r"\s+", a["hook_text"].strip()) if w]
    if not words or len(words) > HOOK_TEXT_MAX_WORDS:
        errors.append(error("HOOK_TEXT_WORDS", f"hook text has {len(words)} words, need 1..{HOOK_TEXT_MAX_WORDS}"))
    low = a["hook_text"].lower()
    for phrase in HOOK_BANNED_PHRASES:
        if phrase in low:
            errors.append(error("HOOK_BANNED_PHRASE", f"hook text contains banned phrase {phrase!r}"))
    if float(a["black_lead_ms"]) != 0.0:
        errors.append(error("HOOK_BLACK_LEAD", f"black lead {a['black_lead_ms']}ms, need 0ms"))
    if float(a["fade_in_ms"]) != 0.0:
        errors.append(error("HOOK_FADE_IN", f"fade-in {a['fade_in_ms']}ms, need 0ms (no slow fade-ins)"))
    if float(a["hook_duration_sec"]) <= 0 or float(a["hook_duration_sec"]) > 3.0:
        errors.append(error("HOOK_DURATION_INVALID", f"hook_duration_sec {a['hook_duration_sec']} must be >0 and <=3.0"))
    return result(skill, errors, {
        "first_motion_delta_ms": a["first_motion_delta_ms"],
        "hook_delta_limit_ms": HOOK_DELTA_MS_MAX,
        "hook_words": len(words),
        "hook_words_max": HOOK_TEXT_MAX_WORDS,
        "black_lead_ms": a["black_lead_ms"],
    })


# 5. video.tactical-caption-renderer
def _rects_overlap(a: dict[str, float], b: dict[str, float]) -> bool:
    return (a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"] and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"])


def _check_caption(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    canvas = a["canvas"]
    box = a["box"]
    kind = a["kind"]
    if kind == "short":
        if canvas["width"] < 1080 or canvas["height"] < 1920:
            errors.append(error("CAPTION_RESOLUTION_LOW", f"short canvas {canvas['width']}x{canvas['height']} < 1080x1920"))
        # Blueprint tool section: tactical captions placed strictly inside
        # top: 180px..1350px on 1080x1920 so TikTok/YT Shorts HUDs never cover text.
        top_min, bottom_max = 180.0, 1350.0
        if box["y"] < top_min or box["y"] + box["h"] > bottom_max:
            errors.append(error("CAPTION_SAFE_ZONE_SHORT", f"short caption box y={box['y']}..{box['y'] + box['h']} outside safe band {top_min}..{bottom_max}"))
    if box["x"] < 0 or box["y"] < 0 or box["w"] <= 0 or box["h"] <= 0 or box["x"] + box["w"] > canvas["width"] or box["y"] + box["h"] > canvas["height"]:
        errors.append(error("CAPTION_OUTSIDE_CANVAS", f"caption box {box} outside canvas {canvas['width']}x{canvas['height']}"))
    for idx, rect in enumerate(a.get("forbidden_rects", [])):
        if _rects_overlap(box, rect):
            errors.append(error("CAPTION_UI_OVERLAP", f"caption box overlaps forbidden UI rect[{idx}] {rect.get('label', '')}"))
    if float(a["contrast_ratio"]) < CAPTION_CONTRAST_MIN:
        errors.append(error("CAPTION_CONTRAST_LOW", f"contrast {a['contrast_ratio']}:1 < {CAPTION_CONTRAST_MIN}:1 WCAG AAA"))
    if len(a["lines"]) > 2:
        errors.append(error("CAPTION_TOO_MANY_LINES", f"{len(a['lines'])} lines > 2"))
    if abs(float(a["sync_error_ms"])) > CAPTION_SYNC_MS_MAX:
        errors.append(error("CAPTION_SYNC_OFF", f"frame sync error {a['sync_error_ms']}ms outside +/-{CAPTION_SYNC_MS_MAX}ms"))
    if a["caption_type"] not in ("tactical_event_callout", "analytical_event_callout"):
        errors.append(error("CAPTION_NOT_EVENT_CALLOUT", "captions must be analytical tactical event callouts, not fake speech subtitles"))
    return result(skill, errors, {
        "kind": kind,
        "caption_type": a["caption_type"],
        "contrast_ratio": a["contrast_ratio"],
        "contrast_min": CAPTION_CONTRAST_MIN,
        "lines": len(a["lines"]),
        "sync_error_ms": a["sync_error_ms"],
        "box": box,
    })


# 6. video.foley-sfx-mastering
def _check_foley(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    lufs = float(a["integrated_lufs"])
    if not math.isfinite(lufs) or abs(lufs - LUFS_TARGET) > LUFS_TOLERANCE:
        errors.append(error("FOLEY_LOUDNESS_OUT_OF_RANGE", f"integrated {lufs} LUFS outside {LUFS_TARGET} +/- {LUFS_TOLERANCE}"))
    tp = float(a["true_peak_dbtp"])
    if not math.isfinite(tp) or tp > TRUE_PEAK_MAX:
        errors.append(error("FOLEY_TRUE_PEAK_TOO_HIGH", f"true peak {tp} dBTP > {TRUE_PEAK_MAX}"))
    if float(a["music_track_pct"]) != 0.0 or float(a["vocal_track_pct"]) != 0.0:
        errors.append(error("FOLEY_MUSIC_OR_VOCAL", f"music/vocal tracks must be 0% (got {a['music_track_pct']}% / {a['vocal_track_pct']}%)"))
    manifest = read_json(ROOT / "os" / "foley_manifest.json")
    entries = {e["id"]: e for e in manifest.get("entries", [])}
    for idx, track in enumerate(a["foley_tracks"]):
        tid = track["id"]
        m = entries.get(tid)
        if m is None:
            errors.append(error("FOLEY_TRACK_NOT_IN_MANIFEST", f"foley_tracks[{idx}] {tid!r} not in CC0 foley manifest"))
            continue
        if not (m.get("cc0") is True and m.get("non_musical") is True and m.get("music") is False and m.get("vocal") is False):
            errors.append(error("FOLEY_MANIFEST_NOT_CC0_NONMUSICAL", f"{tid}: manifest entry is not CC0/non-musical"))
        if m.get("type") != track["type"]:
            errors.append(error("FOLEY_TYPE_MISMATCH", f"{tid}: type {track['type']} != manifest {m.get('type')}"))
        if not (track["cc0"] is True and track["non_musical"] is True and track["manifest_verified"] is True):
            errors.append(error("FOLEY_TRACK_UNVERIFIED", f"{tid}: cc0/non_musical/manifest_verified must all be true"))
    return result(skill, errors, {
        "integrated_lufs": lufs,
        "lufs_target": LUFS_TARGET,
        "lufs_tolerance": LUFS_TOLERANCE,
        "true_peak_dbtp": tp,
        "true_peak_max": TRUE_PEAK_MAX,
        "music_track_pct": a["music_track_pct"],
        "vocal_track_pct": a["vocal_track_pct"],
        "foley_tracks": len(a["foley_tracks"]),
        "manifest_entries": len(entries),
    })


# 7. video.kinetic-edit-assembler
def _check_kinetic(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    kind = a["kind"]
    w, h, fps = int(a["width"]), int(a["height"]), float(a["fps"])
    native = float(a["source_native_fps"])
    if kind == "short":
        if w < 1080 or h < 1920:
            errors.append(error("KINETIC_RESOLUTION_LOW", f"short {w}x{h} < 1080x1920"))
        if abs(w / h - 9 / 16) > 0.01:
            errors.append(error("KINETIC_ASPECT_RATIO", f"short aspect {w/h:.4f} != 9:16"))
    else:
        if w < 1920 or h < 1080:
            errors.append(error("KINETIC_RESOLUTION_LOW", f"long {w}x{h} < 1920x1080"))
        if abs(w / h - 16 / 9) > 0.01:
            errors.append(error("KINETIC_ASPECT_RATIO", f"long aspect {w/h:.4f} != 16:9"))
    if native < 30:
        errors.append(error("KINETIC_SOURCE_FPS_LOW", f"source native fps {native} < 30"))
    if fps < 30 or not (fps >= 59.94 or fps >= native - 0.01):
        errors.append(error("KINETIC_FPS_LOW", f"fps {fps} must be 60fps or source-native >=30fps (source {native})"))
    if float(a["vmaf"]) < VMAF_MIN:
        errors.append(error("KINETIC_VMAF_LOW", f"VMAF {a['vmaf']} < {VMAF_MIN}"))
    if int(a["black_frames"]) != 0:
        errors.append(error("KINETIC_BLACK_FRAMES", f"black_frames {a['black_frames']} != 0"))
    if int(a["corrupt_frames"]) != 0:
        errors.append(error("KINETIC_CORRUPT_FRAMES", f"corrupt_frames {a['corrupt_frames']} != 0"))
    for idx, ramp in enumerate(a.get("speed_ramps", [])):
        expected = {"micro_slomo": 0.5, "traversal": 1.4}.get(ramp["type"])
        if expected is None or abs(float(ramp["rate"]) - expected) > 1e-9:
            errors.append(error("KINETIC_SPEED_RAMP_INVALID", f"speed_ramps[{idx}] {ramp} must be micro_slomo 0.5x or traversal 1.4x"))
    return result(skill, errors, {
        "kind": kind, "width": w, "height": h, "fps": fps, "source_native_fps": native,
        "vmaf": a["vmaf"], "vmaf_min": VMAF_MIN, "black_frames": a["black_frames"], "corrupt_frames": a["corrupt_frames"],
    })


# 8. video.anti-template-mutator
def _check_anti_template(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    hist = int(a["history_videos"])
    cosines = [float(x) for x in a["structural_cosines"]]
    distances = [int(x) for x in a["phash_distances"]]
    if hist == 0:
        if cosines or distances:
            errors.append(error("ANTI_TEMPLATE_HISTORY_MISMATCH", "history_videos=0 but similarity evidence is present"))
    else:
        expected_n = min(hist, 20)
        if not cosines:
            errors.append(error("ANTI_TEMPLATE_EVIDENCE_MISSING", "structural_cosines evidence is missing"))
        if not distances:
            errors.append(error("ANTI_TEMPLATE_EVIDENCE_MISSING", "phash_distances evidence is missing"))
        if len(cosines) < expected_n:
            errors.append(error("ANTI_TEMPLATE_EVIDENCE_SHORT", f"{len(cosines)} structural cosines, need {expected_n} (last 20)"))
        if len(distances) < expected_n:
            errors.append(error("ANTI_TEMPLATE_EVIDENCE_SHORT", f"{len(distances)} pHash distances, need {expected_n} (last 20)"))
    max_cos = max(cosines) if cosines else 0.0
    min_dist = min(distances) if distances else None
    for idx, c in enumerate(cosines):
        if c > MAX_STRUCTURAL_COSINE:
            errors.append(error("ANTI_TEMPLATE_COSINE_HIGH", f"structural cosine[{idx}] {c} > {MAX_STRUCTURAL_COSINE}"))
    for idx, d in enumerate(distances):
        if d < MIN_PHASH_HAMMING:
            errors.append(error("ANTI_TEMPLATE_PHASH_TOO_CLOSE", f"pHash Hamming distance[{idx}] {d} < {MIN_PHASH_HAMMING}"))
    return result(skill, errors, {
        "history_videos": hist,
        "structural_cosines_checked": len(cosines),
        "structural_cosine_max": round(max_cos, 4),
        "structural_cosine_limit": MAX_STRUCTURAL_COSINE,
        "phash_distances_checked": len(distances),
        "phash_hamming_min": min_dist,
        "phash_hamming_floor": MIN_PHASH_HAMMING,
    })


# 9. video.platform-packager-5x
def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def jaccard(a: str, b: str) -> float:
    ta, tb = _tokens(a), _tokens(b)
    if not ta and not tb:
        return 1.0
    return len(ta & tb) / len(ta | tb)


def _check_packager(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    platforms = a["platforms"]
    names = [p["platform"] for p in platforms]
    if sorted(names) != sorted(PLATFORMS) or len(set(names)) != 5:
        errors.append(error("PACKAGER_PLATFORMS_INVALID", f"need exactly one of each {list(PLATFORMS)}, got {names}"))
    title_max = 0.0
    desc_max = 0.0
    pairs = []
    for i in range(len(platforms)):
        for j in range(i + 1, len(platforms)):
            tj = jaccard(platforms[i]["title"], platforms[j]["title"])
            dj = jaccard(platforms[i]["description"], platforms[j]["description"])
            title_max = max(title_max, tj)
            desc_max = max(desc_max, dj)
            pairs.append({"pair": [platforms[i]["platform"], platforms[j]["platform"]], "title_jaccard": round(tj, 4), "description_jaccard": round(dj, 4)})
            if tj > MAX_TITLE_JACCARD:
                errors.append(error("PACKAGER_TITLE_JACCARD_HIGH", f"titles {platforms[i]['platform']}/{platforms[j]['platform']} Jaccard {tj:.3f} > {MAX_TITLE_JACCARD}"))
            if dj > MAX_TITLE_JACCARD:
                errors.append(error("PACKAGER_DESCRIPTION_JACCARD_HIGH", f"descriptions {platforms[i]['platform']}/{platforms[j]['platform']} Jaccard {dj:.3f} > {MAX_TITLE_JACCARD}"))
    hashes: list[str] = []
    thumb_evidence = []
    for p in platforms:
        t = p["thumbnail"]
        hashes.append(t["sha256"])
        if t.get("black") is True:
            errors.append(error("PACKAGER_THUMBNAIL_BLACK", f"{p['platform']}: black thumbnail is forbidden"))
        if t.get("black") is not False:
            errors.append(error("PACKAGER_THUMBNAIL_BLACK_EVIDENCE", f"{p['platform']}: thumbnail black=false evidence is required"))
        ocr = t["ocr"]
        if not (ocr.get("verified") is True and ocr.get("legible") is True and int(ocr.get("width_px", 0)) == 160 and str(ocr.get("text", "")).strip()):
            errors.append(error("PACKAGER_THUMBNAIL_OCR_NOT_LEGIBLE", f"{p['platform']}: thumbnail must be OCR-verified legible at 160px width"))
        thumb_evidence.append({"platform": p["platform"], "sha256": t["sha256"], "width": t["width"], "height": t["height"], "ocr": ocr})
    if len(set(hashes)) != 5:
        errors.append(error("PACKAGER_THUMBNAIL_DUPLICATE", f"{len(set(hashes))}/5 unique thumbnail hashes; need 5 unique thumbnails"))
    return result(skill, errors, {
        "kind": a["kind"],
        "platforms": names,
        "title_jaccard_max": round(title_max, 4),
        "description_jaccard_max": round(desc_max, 4),
        "jaccard_limit": MAX_TITLE_JACCARD,
        "pairs": pairs,
        "unique_thumbnails": len(set(hashes)),
        "thumbnails_ocr_legible_at_160px": sum(1 for t in thumb_evidence if t["ocr"].get("verified") is True and t["ocr"].get("legible") is True and t["ocr"].get("width_px") == 160),
        "thumbnails": thumb_evidence,
    })


# 10. video.multi-platform-publisher
def _check_publisher(skill: str, a: dict[str, Any], **_: Any) -> dict[str, Any]:
    from quotas import check_quota  # local import keeps gate standalone

    errors: list[dict[str, Any]] = []
    uploads = a["uploads"]
    existing = set(a.get("existing_video_ids", []))
    seen_ids: set[str] = set()
    seen_platform_hashes: set[tuple[str, str]] = set()
    duplicates = 0
    for idx, up in enumerate(uploads):
        vid = up["video_id"]
        key = (up["platform"], up["video_sha256"])
        if vid in existing:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] video_id {vid!r} is already in existing_video_ids"))
        if vid in seen_ids:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] duplicate video_id {vid!r}"))
        if key in seen_platform_hashes:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] duplicate {up['platform']} upload for sha {up['video_sha256'][:12]}..."))
        seen_ids.add(vid)
        seen_platform_hashes.add(key)
        if up["adapter_preflight"].get("ok") is not True:
            errors.append(error("PUBLISHER_ADAPTER_PREFLIGHT_FAILED", f"upload[{idx}] adapter_preflight.ok is not true"))
        q = up["quota_preflight"]
        if q.get("ok") is not True:
            errors.append(error("PUBLISHER_QUOTA_PREFLIGHT_FAILED", f"upload[{idx}] quota_preflight.ok is not true"))
        if q.get("platform") != up["platform"]:
            errors.append(error("PUBLISHER_QUOTA_PLATFORM_MISMATCH", f"upload[{idx}] quota platform {q.get('platform')!r} != {up['platform']!r}"))
        usage = {k: v for k, v in q.items() if k not in ("ok", "platform", "route", "upload_enabled", "violations")}
        usage["route"] = q.get("route", up["adapter_preflight"].get("route"))
        computed = check_quota(up["platform"], usage)
        if not computed["ok"]:
            errors.append(error("PUBLISHER_QUOTA_PREFLIGHT_FAILED", f"upload[{idx}] {up['platform']}: {[v['code'] for v in computed['violations']]}"))
        if up["platform"] == "dailymotion" and computed.get("upload_enabled") is False:
            errors.append(error("PUBLISHER_DAILYMOTION_PAUSED", f"upload[{idx}] Dailymotion is paused; route to staged human upload, not a receipt"))
    ledger_path = Path(a["ledger_path"])
    if not ledger_path.is_absolute():
        ledger_path = ROOT / ledger_path
    summary, ledger_errors = verify_ledger(ledger_path)
    errors.extend(ledger_errors)
    entries: list[dict[str, Any]] = []
    if not ledger_errors:
        entries, _ = read_ledger_entries(ledger_path)
        ledger_schema = read_json(ROOT / "os" / "schemas" / "published_ledger_entry.schema.json")
        for idx, entry in enumerate(entries):
            for msg in validate_schema(entry, ledger_schema, path=f"ledger[{idx}]"):
                errors.append(error("PUBLISHER_LEDGER_SCHEMA", msg))
        receipts = []
        for e in entries:
            if e.get("receipt") is True:
                receipts.append(e)
        by_key = {(e.get("platform"), e.get("video_id"), e.get("video_sha256")): e for e in receipts}
        for idx, up in enumerate(uploads):
            key = (up["platform"], up["video_id"], up["video_sha256"])
            if key not in by_key:
                errors.append(error("PUBLISHER_RECEIPT_MISSING", f"upload[{idx}] {up['platform']}/{up['video_id']} has no immutable receipt in published_ledger.jsonl"))
        ledger_ids = [e.get("video_id") for e in entries if isinstance(e, dict)]
        if len(ledger_ids) != len(set(ledger_ids)):
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", "published_ledger.jsonl contains duplicate video_id receipts"))
    return result(skill, errors, {
        "uploads": len(uploads),
        "duplicate_uploads": duplicates,
        "quota_preflight_pct": 100.0 if not any(e["code"].startswith("PUBLISHER_QUOTA") for e in errors) else 0.0,
        "ledger_path": str(ledger_path),
        "ledger_entries": summary.get("entries", 0) if isinstance(summary, dict) else 0,
        "ledger_head": summary.get("head") if isinstance(summary, dict) else None,
        "receipts": sum(1 for e in entries if e.get("receipt") is True) if entries else 0,
    })


def evaluate_clip_fixture(artifact: dict[str, Any], *, registry_entries: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Evaluate a raw gameplay clip fixture across the clip-level skill bars."""
    checks: dict[str, Any] = {}
    checks["video.clip-provenance-audit"] = verify_skill("video.clip-provenance-audit", artifact["provenance"], registry_entries=registry_entries)
    if artifact.get("moment") is not None:
        checks["video.moment-signal-extractor"] = verify_skill("video.moment-signal-extractor", artifact["moment"])
    if artifact.get("hook") is not None:
        checks["video.hook-3s-choreographer"] = verify_skill("video.hook-3s-choreographer", artifact["hook"])
    if artifact.get("caption") is not None:
        checks["video.tactical-caption-renderer"] = verify_skill("video.tactical-caption-renderer", artifact["caption"])
    if artifact.get("foley") is not None:
        checks["video.foley-sfx-mastering"] = verify_skill("video.foley-sfx-mastering", artifact["foley"])
    if artifact.get("kinetic") is not None:
        checks["video.kinetic-edit-assembler"] = verify_skill("video.kinetic-edit-assembler", artifact["kinetic"])
    if artifact.get("anti_template") is not None:
        checks["video.anti-template-mutator"] = verify_skill("video.anti-template-mutator", artifact["anti_template"])
    errors: list[dict[str, Any]] = []
    for res in checks.values():
        errors.extend(res.get("errors", []))
    return {"ok": len(errors) == 0, "errors": errors, "checks": checks}

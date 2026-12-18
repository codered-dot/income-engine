"""Deterministic verifiers for the 10 blueprint VIDEO skills.

Every bar is fail-closed and taken from
plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md section B1 and the supplement.
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import re
import subprocess
import sys
import wave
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

# ---------------------------------------------------------------------------
# S1: Silero VAD v6.3 pinned ONNX artifact + deterministic offline fallback.
# ---------------------------------------------------------------------------
SILERO_VAD_VERSION = "v6.3"
SILERO_VAD_COMMIT = "63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01"
SILERO_VAD_SHA256 = "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31"
SILERO_VAD_MODEL_PATH = ROOT / "os" / "models" / "silero_vad.onnx"
SILERO_VAD_LICENSE_PATH = ROOT / "os" / "models" / "silero_vad.LICENSE"
SILERO_VAD_THRESHOLD = 0.50
SILERO_VAD_SAMPLE_RATE = 16000
SILERO_VAD_FRAME_SAMPLES = 512
SPEECH_PROB_MAX = 0.05

# ---------------------------------------------------------------------------
# S6: VMAF libvmaf proof rule (vmaf_v0.6.1 vs lossless timeline reference).
# ---------------------------------------------------------------------------
VMAF_MODEL_VERSION = "vmaf_v0.6.1"
VMAF_LIBVMAF_MODEL_SPEC = "model=version=vmaf_v0.6.1"
VMAF_FALLBACK_SYSTEM_MODEL_PATH = "/usr/local/share/model/vmaf_v0.6.1.json"
VMAF_REFERENCE = "lossless_timeline_reference"
VMAF_FFMPEG_COMMAND_TEMPLATE = (
    'ffmpeg -hide_banner -r {fps} -i "{encoded_output_mp4}" -r {fps} -i "{lossless_reference_mkv}" '
    '-an -sn -lavfi "[0:v]setpts=PTS-STARTPTS,format=yuv420p[dist];[1:v]setpts=PTS-STARTPTS,format=yuv420p[ref];'
    '[dist][ref]libvmaf=model=version=vmaf_v0.6.1:n_threads=4:log_fmt=json:log_path={vmaf_json_out}" -f null -'
)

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
FOLEY_ALLOWED_ASSETS = ("impact_punch", "impact_thud", "riser_whoosh", "ui_click_tick", "hit_marker")
FOLEY_ASSET_TYPE = {
    "impact_punch": "impact",
    "impact_thud": "impact",
    "riser_whoosh": "riser",
    "ui_click_tick": "ui_click",
    "hit_marker": "hit_marker",
}


def silero_vad_artifact_status(model_path: str | Path = SILERO_VAD_MODEL_PATH) -> dict[str, Any]:
    """Pre-load SHA-256 verification; any mismatch fails closed."""
    p = Path(model_path)
    status: dict[str, Any] = {
        "version": SILERO_VAD_VERSION,
        "commit": SILERO_VAD_COMMIT,
        "path": str(p),
        "expected_sha256": SILERO_VAD_SHA256,
    }
    if not p.is_file():
        return {**status, "present": False, "sha256_ok": False, "ok": False, "error": "SILERO_VAD_ARTIFACT_MISSING"}
    actual = hashlib.sha256(p.read_bytes()).hexdigest()
    status["present"] = True
    status["actual_sha256"] = actual
    status["sha256_ok"] = actual == SILERO_VAD_SHA256
    status["ok"] = status["sha256_ok"]
    if actual != SILERO_VAD_SHA256:
        status["error"] = "SILERO_VAD_SHA256_MISMATCH"
    return status


def deterministic_speech_prob(
    *,
    band_energy_ratio: float = 0.0,
    spectral_flatness: float = 0.0,
    zero_crossing_stability: float = 0.0,
) -> float:
    """Approved offline fallback from deterministic spectral/VAD fields.

    band_energy_ratio: 300-3400 Hz energy share (0..1).
    spectral_flatness: spectral flatness 0..1 (low = tonal/music, high = noise/speech).
    zero_crossing_stability: 0..1 stability of ZCR across frames.
    Returns a probability in [0, 1]; caller still enforces < 0.05.
    """
    ber = max(0.0, min(1.0, float(band_energy_ratio or 0.0)))
    flat = max(0.0, min(1.0, float(spectral_flatness or 0.0)))
    zcr = max(0.0, min(1.0, float(zero_crossing_stability or 0.0)))
    # Deterministic weighted estimate: band-limited energy, mid flatness, stable ZCR.
    prob = 0.55 * ber + 0.25 * (1.0 - abs(flat - 0.55) / 0.55) * flat + 0.20 * zcr
    return max(0.0, min(1.0, prob))


def _decode_pcm_s16le_mono_16k(video_path: str | Path) -> bytes:
    ffmpeg = "ffmpeg"
    cmd = [
        ffmpeg, "-v", "error", "-i", str(video_path), "-vn", "-ac", "1", "-ar", str(SILERO_VAD_SAMPLE_RATE),
        "-f", "s16le", "-acodec", "pcm_s16le", "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, timeout=120)
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or b"ffmpeg decode failed").decode("utf-8", "replace")[:300])
    return proc.stdout


def silero_vad_speech_prob(video_path: str | Path, *, model_path: str | Path = SILERO_VAD_MODEL_PATH, threshold: float = SILERO_VAD_THRESHOLD) -> float:
    """Compute speech_prob via Silero VAD v6.3 ONNX (16 kHz mono PCM, frame threshold 0.50).

    Raises SileroVadIntegrityError on SHA-256 mismatch (fail closed).
    Raises RuntimeError when onnxruntime is unavailable (caller must use the
    approved deterministic spectral/VAD fallback; runtime downloads are forbidden).
    """
    status = silero_vad_artifact_status(model_path)
    if status.get("present") and not status.get("sha256_ok"):
        raise ValueError("SILERO_VAD_SHA256_MISMATCH")
    if not status.get("present"):
        raise FileNotFoundError("SILERO_VAD_ARTIFACT_MISSING")
    try:
        import numpy as np  # type: ignore
        import onnxruntime as ort  # type: ignore
    except Exception as exc:
        raise RuntimeError(f"SILERO_VAD_RUNTIME_UNAVAILABLE: {exc}") from exc
    pcm = _decode_pcm_s16le_mono_16k(video_path)
    samples = np.frombuffer(pcm, dtype="<i2").astype("float32") / 32768.0
    session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    input_names = {i.name for i in session.get_inputs()}
    state = np.zeros((2, 1, 128), dtype="float32")
    sr = np.array(SILERO_VAD_SAMPLE_RATE, dtype="int64")
    speech_frames = 0
    total_frames = 0
    for start in range(0, max(0, len(samples) - SILERO_VAD_FRAME_SAMPLES + 1), SILERO_VAD_FRAME_SAMPLES):
        chunk = samples[start:start + SILERO_VAD_FRAME_SAMPLES].reshape(1, -1)
        total_frames += 1
        feeds: dict[str, Any] = {}
        if "input" in input_names:
            feeds["input"] = chunk
            feeds["state"] = state
            feeds["sr"] = sr
        else:
            feeds["input"] = chunk
            for nm in input_names:
                if nm != "input":
                    feeds[nm] = state
        out = session.run(None, feeds)
        prob = float(np.asarray(out[0]).reshape(-1)[0])
        if len(out) > 1:
            state = np.asarray(out[1], dtype="float32")
        if prob >= threshold:
            speech_frames += 1
    return speech_frames / total_frames if total_frames else 0.0


def estimate_speech_prob(video_path: str | Path | None = None, *, deterministic_fields: dict[str, Any] | None = None, model_path: str | Path = SILERO_VAD_MODEL_PATH) -> dict[str, Any]:
    """Approved S1 speech_prob estimator. Never downloads anything at runtime."""
    status = silero_vad_artifact_status(model_path)
    if status.get("present") and not status.get("sha256_ok"):
        return {"ok": False, "mode": "fail_closed_sha256_mismatch", "speech_prob": None, "error": "SILERO_VAD_SHA256_MISMATCH", "artifact": status}
    if status.get("present") and video_path is not None:
        try:
            prob = silero_vad_speech_prob(video_path, model_path=model_path)
            return {"ok": True, "mode": "silero_vad_v6.3_onnx", "speech_prob": prob, "artifact": status}
        except RuntimeError as exc:
            if "RUNTIME_UNAVAILABLE" not in str(exc):
                return {"ok": False, "mode": "silero_failed", "speech_prob": None, "error": str(exc), "artifact": status}
    if deterministic_fields is None:
        return {"ok": False, "mode": "offline_fallback_missing_fields", "speech_prob": None, "error": "DETERMINISTIC_VAD_FIELDS_MISSING", "artifact": status}
    prob = deterministic_speech_prob(
        band_energy_ratio=deterministic_fields.get("band_energy_ratio", deterministic_fields.get("speech_band_energy_ratio", 0.0)),
        spectral_flatness=deterministic_fields.get("spectral_flatness", 0.0),
        zero_crossing_stability=deterministic_fields.get("zero_crossing_stability", 0.0),
    )
    return {"ok": True, "mode": "deterministic_spectral_vad_fallback", "speech_prob": prob, "artifact": status}


def _fps_text(fps: float) -> str:
    value = float(fps)
    return str(int(value)) if value.is_integer() else str(value)


def build_libvmaf_command(*, encoded: str, reference: str, fps: float, vmaf_json_out: str, ffmpeg: str = "ffmpeg") -> list[str]:
    """Return the exact S6 zero-spend FFmpeg libvmaf argv."""
    filt = (
        "[0:v]setpts=PTS-STARTPTS,format=yuv420p[dist];"
        "[1:v]setpts=PTS-STARTPTS,format=yuv420p[ref];"
        f"[dist][ref]libvmaf=model=version={VMAF_MODEL_VERSION}:n_threads=4:log_fmt=json:log_path={vmaf_json_out}"
    )
    fps_text = _fps_text(fps)
    return [
        ffmpeg, "-hide_banner", "-r", fps_text, "-i", str(encoded), "-r", fps_text, "-i", str(reference),
        "-an", "-sn", "-lavfi", filt, "-f", "null", "-",
    ]


def build_libvmaf_command_string(*, encoded: str, reference: str, fps: float, vmaf_json_out: str, ffmpeg: str = "ffmpeg") -> str:
    return VMAF_FFMPEG_COMMAND_TEMPLATE.format(
        fps=_fps_text(fps), encoded_output_mp4=encoded, lossless_reference_mkv=reference, vmaf_json_out=vmaf_json_out,
    ).replace("ffmpeg -hide_banner", f"{ffmpeg} -hide_banner", 1)


def parse_libvmaf_json(data: Any) -> float | None:
    """Extract pooled_metrics.vmaf.mean from a libvmaf JSON log; None if absent/non-finite."""
    if not isinstance(data, dict):
        return None
    try:
        value = data["pooled_metrics"]["vmaf"]["mean"]
    except Exception:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    f = float(value)
    return f if math.isfinite(f) else None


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
def _foley_manifest_errors(manifest: Any) -> tuple[dict[str, dict[str, Any]], list[str]]:
    problems: list[str] = []
    entries_by_id: dict[str, dict[str, Any]] = {}
    if not isinstance(manifest, dict):
        return entries_by_id, ["foley manifest must be a JSON object"]
    if manifest.get("schema_version") != "2026.12.1":
        problems.append("foley manifest schema_version must be 2026.12.1")
    if manifest.get("license") != "CC0-1.0":
        problems.append("foley manifest license must be CC0-1.0")
    if manifest.get("license_url") != "https://creativecommons.org/publicdomain/zero/1.0/":
        problems.append("foley manifest license_url must be the CC0 1.0 URL")
    allowed = manifest.get("entries_allowed")
    if list(allowed or []) != list(FOLEY_ALLOWED_ASSETS):
        problems.append(f"foley entries_allowed must be exactly {list(FOLEY_ALLOWED_ASSETS)}")
    entries = manifest.get("entries")
    if not isinstance(entries, list) or not entries:
        problems.append("foley manifest entries must be a non-empty list")
        return entries_by_id, problems
    seen: set[str] = set()
    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            problems.append(f"entries[{idx}] must be an object")
            continue
        aid = entry.get("asset_id")
        if not isinstance(aid, str) or aid not in FOLEY_ALLOWED_ASSETS:
            problems.append(f"entries[{idx}] asset_id {aid!r} not in {list(FOLEY_ALLOWED_ASSETS)}")
            continue
        if aid in seen:
            problems.append(f"duplicate foley asset_id {aid!r}")
        seen.add(aid)
        entries_by_id[aid] = entry
        required = ("asset_id", "relative_path", "sha256", "cc0", "origin", "generator_script", "duration_s", "is_musical", "contains_vocals", "melodic_notes_count")
        missing = [f for f in required if f not in entry]
        if missing:
            problems.append(f"{aid}: missing required field(s) {missing}")
        if entry.get("cc0") is not True:
            problems.append(f"{aid}: cc0 must be true")
        if entry.get("origin") != "in_repo_deterministic_synthesis":
            problems.append(f"{aid}: origin must be in_repo_deterministic_synthesis")
        if entry.get("is_musical") is not False:
            problems.append(f"{aid}: is_musical must be false (strictly non-musical foley)")
        if entry.get("contains_vocals") is not False:
            problems.append(f"{aid}: contains_vocals must be false")
        if entry.get("melodic_notes_count") != 0:
            problems.append(f"{aid}: melodic_notes_count must be 0")
        dur = entry.get("duration_s")
        if not is_number(dur) or float(dur) <= 0 or float(dur) > 2.5:
            problems.append(f"{aid}: duration_s {dur!r} must be > 0 and <= 2.5")
        rel = entry.get("relative_path")
        if not isinstance(rel, str) or rel != f"os/assets/foley/{aid}.wav":
            problems.append(f"{aid}: relative_path must be os/assets/foley/{aid}.wav")
        else:
            asset_path = ROOT / rel
            if not asset_path.is_file():
                problems.append(f"{aid}: asset missing at {rel}")
            else:
                raw = asset_path.read_bytes()
                actual_sha = hashlib.sha256(raw).hexdigest()
                if entry.get("sha256") != actual_sha:
                    problems.append(f"{aid}: sha256 mismatch (manifest {entry.get('sha256')!r}, actual {actual_sha})")
                try:
                    with wave.open(io.BytesIO(raw), "rb") as wf:
                        rate = wf.getframerate()
                        frames = wf.getnframes()
                        width = wf.getsampwidth()
                        ch = wf.getnchannels()
                    if rate != 48000 or width != 2:
                        problems.append(f"{aid}: WAV must be 48 kHz 16-bit (got {rate} Hz {width * 8}-bit)")
                    measured = frames / rate if rate else 0.0
                    if is_number(dur) and abs(measured - float(dur)) > 0.01:
                        problems.append(f"{aid}: dynamics duration {measured:.4f}s != manifest duration_s {dur}")
                except Exception as exc:
                    problems.append(f"{aid}: WAV unreadable: {exc}")
        gen = entry.get("generator_script")
        if not isinstance(gen, str) or not gen or not (ROOT / gen).is_file():
            problems.append(f"{aid}: generator_script missing at {gen!r}")
    for aid in FOLEY_ALLOWED_ASSETS:
        if aid not in seen:
            problems.append(f"missing allowed foley asset {aid!r}")
    return entries_by_id, problems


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
    entries, manifest_problems = _foley_manifest_errors(manifest)
    if manifest_problems:
        errors.append(error("FOLEY_MANIFEST_INVALID", "; ".join(manifest_problems[:6]), {"problems": manifest_problems}))
    for idx, track in enumerate(a["foley_tracks"]):
        tid = track["id"]
        m = entries.get(tid)
        if m is None:
            errors.append(error("FOLEY_TRACK_NOT_IN_MANIFEST", f"foley_tracks[{idx}] {tid!r} not in CC0 foley manifest"))
            continue
        if not (m.get("cc0") is True and m.get("is_musical") is False and m.get("contains_vocals") is False and m.get("melodic_notes_count") == 0):
            errors.append(error("FOLEY_MANIFEST_NOT_CC0_NONMUSICAL", f"{tid}: manifest entry is not CC0/non-musical"))
        expected_type = FOLEY_ASSET_TYPE.get(tid)
        if expected_type != track["type"]:
            errors.append(error("FOLEY_TYPE_MISMATCH", f"{tid}: type {track['type']} != manifest {expected_type}"))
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
        "manifest_license": manifest.get("license") if isinstance(manifest, dict) else None,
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
    proof = a.get("vmaf_proof")
    if isinstance(proof, dict):
        if proof.get("tool") != "ffmpeg_libvmaf":
            errors.append(error("KINETIC_VMAF_PROOF_INVALID", f"vmaf_proof.tool must be ffmpeg_libvmaf, got {proof.get('tool')!r}"))
        if proof.get("model_version") != VMAF_MODEL_VERSION:
            errors.append(error("KINETIC_VMAF_PROOF_INVALID", f"vmaf_proof.model_version must be {VMAF_MODEL_VERSION}, got {proof.get('model_version')!r}"))
        if proof.get("reference") != VMAF_REFERENCE:
            errors.append(error("KINETIC_VMAF_PROOF_INVALID", f"vmaf_proof.reference must be {VMAF_REFERENCE}, got {proof.get('reference')!r}"))
    for field in ("vmaf_measured_by", "vmaf_tool"):
        if field in a and a.get(field) not in ("ffmpeg_libvmaf", "libvmaf", None):
            errors.append(error("KINETIC_VMAF_PROOF_INVALID", f"{field}={a.get(field)!r} is not FFmpeg libvmaf"))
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
        "vmaf": a["vmaf"], "vmaf_min": VMAF_MIN, "vmaf_model_version": VMAF_MODEL_VERSION,
        "vmaf_reference": VMAF_REFERENCE, "vmaf_proof_present": isinstance(proof, dict),
        "black_frames": a["black_frames"], "corrupt_frames": a["corrupt_frames"],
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
def _ledger_platform(platform: str, kind: str | None = None) -> str:
    if platform == "youtube":
        return "youtube_long" if kind == "long" else "youtube_shorts"
    return platform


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
        base_platform = up["platform"]
        kind = up.get("format") or up.get("kind")
        ledger_platform = _ledger_platform(base_platform, kind)
        key = (ledger_platform, up["video_sha256"])
        if vid in existing:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] video_id {vid!r} is already in existing_video_ids"))
        if vid in seen_ids:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] duplicate video_id {vid!r}"))
        if key in seen_platform_hashes:
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", f"upload[{idx}] duplicate {ledger_platform} upload for sha {up['video_sha256'][:12]}..."))
        seen_ids.add(vid)
        seen_platform_hashes.add(key)
        if up["adapter_preflight"].get("ok") is not True:
            errors.append(error("PUBLISHER_ADAPTER_PREFLIGHT_FAILED", f"upload[{idx}] adapter_preflight.ok is not true"))
        q = up["quota_preflight"]
        quota_base = "youtube" if base_platform in ("youtube", "youtube_shorts", "youtube_long") else base_platform
        if q.get("ok") is not True:
            errors.append(error("PUBLISHER_QUOTA_PREFLIGHT_FAILED", f"upload[{idx}] quota_preflight.ok is not true"))
        quota_platform = q.get("platform")
        if quota_platform not in (base_platform, ledger_platform, quota_base):
            errors.append(error("PUBLISHER_QUOTA_PLATFORM_MISMATCH", f"upload[{idx}] quota platform {quota_platform!r} != {base_platform!r}"))
        usage = {k: v for k, v in q.items() if k not in ("ok", "platform", "route", "upload_enabled", "violations")}
        usage["route"] = q.get("route", up["adapter_preflight"].get("route"))
        computed = check_quota(quota_base, usage)
        if not computed["ok"]:
            errors.append(error("PUBLISHER_QUOTA_PREFLIGHT_FAILED", f"upload[{idx}] {base_platform}: {[v['code'] for v in computed['violations']]}"))
        if quota_base == "dailymotion" and computed.get("upload_enabled") is False:
            errors.append(error("PUBLISHER_DAILYMOTION_PAUSED", f"upload[{idx}] Dailymotion is paused; route to staged human upload, not a receipt"))
    ledger_path = Path(a["ledger_path"])
    if not ledger_path.is_absolute():
        ledger_path = ROOT / ledger_path
    summary, ledger_errors = verify_ledger(ledger_path)
    errors.extend(ledger_errors)
    entries: list[dict[str, Any]] = []
    if not ledger_errors:
        entries, _ = read_ledger_entries(ledger_path)
        # Schema validation (including uniqueItems + URI/date-time formats) is
        # already enforced fail-closed by verify_ledger() for published_ledger.jsonl.
        receipts = [e for e in entries if e.get("external_video_id")]
        by_key = {(e.get("platform"), e.get("external_video_id"), e.get("video_sha256")): e for e in receipts}
        for idx, up in enumerate(uploads):
            ledger_platform = _ledger_platform(up["platform"], up.get("format") or up.get("kind"))
            key = (ledger_platform, up["video_id"], up["video_sha256"])
            if key not in by_key:
                errors.append(error("PUBLISHER_RECEIPT_MISSING", f"upload[{idx}] {ledger_platform}/{up['video_id']} has no immutable receipt in published_ledger.jsonl"))
        ledger_ids = [e.get("external_video_id") for e in entries if isinstance(e, dict)]
        if len(ledger_ids) != len(set(ledger_ids)):
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", "published_ledger.jsonl contains duplicate external_video_id receipts"))
        ledger_keys = [(e.get("platform"), e.get("video_sha256")) for e in entries if isinstance(e, dict)]
        if len(ledger_keys) != len(set(ledger_keys)):
            duplicates += 1
            errors.append(error("PUBLISHER_DUPLICATE_UPLOAD", "published_ledger.jsonl contains duplicate platform/video_sha256 receipts"))
    return result(skill, errors, {
        "uploads": len(uploads),
        "duplicate_uploads": duplicates,
        "quota_preflight_pct": 100.0 if not any(e["code"].startswith("PUBLISHER_QUOTA") for e in errors) else 0.0,
        "ledger_path": str(ledger_path),
        "ledger_entries": summary.get("entries", 0) if isinstance(summary, dict) else 0,
        "ledger_head": summary.get("head") if isinstance(summary, dict) else None,
        "receipts": sum(1 for e in entries if e.get("external_video_id")) if entries else 0,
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
# === CODERED VIDEO METRICS CLI APPEND BLOCK (append after line 848) ===
import argparse as _vm_argparse
import sys as _vm_sys
import tempfile as _vm_tempfile


def _vm_probe_stream(video_path: Path) -> dict:
    if not video_path.exists():
        raise FileNotFoundError(f"ERR_VIDEO_NOT_FOUND: {video_path}")
    proc = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(video_path)],
        capture_output=True, text=True, check=True,
    )
    info = json.loads(proc.stdout)
    streams = info.get("streams", [])
    vs = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not vs:
        raise RuntimeError(f"ERR_NO_VIDEO_STREAM: {video_path}")
    aus = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fps_raw = str(vs.get("r_frame_rate") or "30/1")
    num, _, den = fps_raw.partition("/")
    fps = round(float(num) / max(float(den or 1.0), 1.0), 3)
    return {
        "width": int(vs.get("width") or 0),
        "height": int(vs.get("height") or 0),
        "fps": fps,
        "duration_s": round(float(info.get("format", {}).get("duration") or 0.0), 3),
        "bitrate_bps": int(float(info.get("format", {}).get("bit_rate") or 0)),
        "size_bytes": int(video_path.stat().st_size),
        "has_audio": aus is not None,
    }


def _vm_ffmpeg_has_libvmaf() -> bool:
    proc = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True)
    return proc.returncode == 0 and "libvmaf" in proc.stdout


def _vm_compute_deterministic_audio_fields(video_path: Path) -> dict:
    import math as _m
    import numpy as _np

    proc = subprocess.run(
        [
            "ffmpeg", "-v", "error", "-i", str(video_path),
            "-vn", "-ac", "1", "-ar", "16000", "-t", "180", "-f", "s16le", "pipe:1",
        ],
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ERR_AUDIO_DECODE_FAILED: {proc.stderr.decode('utf-8', 'ignore')}")
    samples = _np.frombuffer(proc.stdout, dtype=_np.int16).astype(_np.float32) / 32768.0
    if len(samples) < 512:
        raise RuntimeError(f"ERR_AUDIO_TOO_SHORT_OR_MISSING: {video_path} samples={len(samples)}")

    frame_len = 512
    hop = 512
    n_frames = len(samples) // hop
    win = _np.hanning(frame_len)
    freqs = _np.fft.rfftfreq(frame_len, d=1.0 / 16000.0)
    voice_mask = (freqs >= 300.0) & (freqs <= 3400.0)
    total_mask = freqs >= 40.0

    ratios, flats, zcrs, frame_probs = [], [], [], []
    for idx in range(n_frames):
        fr = samples[idx * hop : idx * hop + frame_len]
        rms = float(_np.sqrt(_np.mean(fr * fr) + 1e-12))
        rms_db = 20.0 * _m.log10(rms)
        zcr = float(_np.mean(_np.abs(_np.diff(_np.signbit(fr)))))
        spec = _np.abs(_np.fft.rfft(fr * win)) ** 2 + 1e-12
        band_ratio = float(_np.sum(spec[voice_mask])) / max(float(_np.sum(spec[total_mask])), 1e-12)
        sub_spec = spec[voice_mask]
        flatness = float(_np.exp(_np.mean(_np.log(sub_spec))) / (_np.mean(sub_spec) + 1e-12))
        if rms_db > -38.0 and band_ratio > 0.58 and flatness < 0.22 and 0.02 <= zcr <= 0.25:
            p = min(0.99, (band_ratio - 0.50) * 1.5 * (1.0 - flatness))
        else:
            p = 0.01 if rms_db > -45.0 else 0.0
        ratios.append(band_ratio)
        flats.append(flatness)
        zcrs.append(zcr)
        frame_probs.append(p)

    voiced_frac = float(_np.mean([1.0 if vp >= 0.20 else 0.0 for vp in frame_probs]))
    speech_prob = (
        round(float(_np.percentile(frame_probs, 90)), 4)
        if voiced_frac >= 0.04
        else round(float(_np.mean(frame_probs)), 4)
    )
    overall_rms = round(20.0 * _m.log10(float(_np.sqrt(_np.mean(samples * samples) + 1e-12))), 2)
    return {
        "speech_prob": speech_prob,
        "speech_prob_max": speech_prob,
        "speech_prob_est": speech_prob,
        "vad_prob": speech_prob,
        "vad_speech_prob": speech_prob,
        "speech_ratio": voiced_frac,
        "speech_band_energy_ratio": round(float(_np.mean(ratios)), 4),
        "spectral_flatness": round(float(_np.mean(flats)), 4),
        "zero_crossing_rate": round(float(_np.mean(zcrs)), 4),
        "voiced_frame_ratio": round(voiced_frac, 4),
        "voiced_ratio": round(voiced_frac, 4),
        "rms_db": overall_rms,
        "source": "ffmpeg_pcm_spectral_vad",
    }


def _vm_measure_speech(video_path: Path) -> dict:
    try:
        silero_res = estimate_speech_prob(str(video_path))
    except Exception as exc:
        if "sha" in str(exc).lower() and "mismatch" in str(exc).lower():
            raise
        silero_res = {"ok": False, "reason": str(exc)}
    if "sha" in str(silero_res).lower() and "mismatch" in str(silero_res).lower():
        raise RuntimeError(f"ERR_SILERO_SHA_MISMATCH: {silero_res}")

    silero_ok = bool(isinstance(silero_res, dict) and silero_res.get("ok") and silero_res.get("speech_prob") is not None)
    silero_sp = float(silero_res["speech_prob"]) if silero_ok else None

    fields = _vm_compute_deterministic_audio_fields(video_path)
    # Always compute the deterministic spectral value itself (passing the video path would
    # return Silero's probability again and hide the deterministic signal).
    det_res = estimate_speech_prob(None, deterministic_fields=fields)
    if not isinstance(det_res, dict) or not det_res.get("ok") or det_res.get("speech_prob") is None:
        raise RuntimeError(f"ERR_SPEECH_MEASUREMENT_FAILED: {det_res}")
    det_sp = float(det_res["speech_prob"])
    det_max = float(fields.get("speech_prob_max", det_sp))

    if silero_ok:
        sp_val = float(silero_sp)
        sp_max = float(silero_res.get("speech_prob_max", silero_sp))
        mode = "silero_vad_v6.3_onnx"
        details = {"silero": silero_res, "deterministic": det_res}
        # Synthetic harmonic voice guard: pure tonal signals (very low spectral flatness)
        # are not speech to Silero, so fail closed when the deterministic spectral check
        # flags them. Real gameplay audio has flatness ~0.2 and is left to Silero.
        if float(fields.get("spectral_flatness", 1.0)) < 0.05 and det_max > sp_max:
            sp_val = max(sp_val, det_sp)
            sp_max = det_max
            mode = "silero_vad_v6.3_onnx+harmonic_guard"
    else:
        sp_val = det_sp
        sp_max = det_max
        mode = str(det_res.get("mode", "deterministic_spectral_vad"))
        details = det_res

    return {
        "speech_prob": sp_val,
        "speech_prob_max": sp_max,
        "speech_mode": mode,
        "speech_details": details,
        "deterministic_fields": fields,
    }


def _vm_measure_vmaf(encoded_path: Path, ref_path: Path, fps: float) -> dict:
    if not ref_path or not ref_path.exists():
        raise FileNotFoundError(f"ERR_MISSING_LOSSLESS_VMAF_REFERENCE: {ref_path}")
    if not _vm_ffmpeg_has_libvmaf():
        raise RuntimeError("ERR_FFMPEG_MISSING_LIBVMAF: install static ffmpeg with --enable-libvmaf")

    enc_meta = _vm_probe_stream(encoded_path)
    ref_meta = _vm_probe_stream(ref_path)
    if ref_meta["duration_s"] <= 0.5:
        raise RuntimeError(f"ERR_INVALID_REFERENCE_DURATION: {ref_meta['duration_s']}")

    with _vm_tempfile.TemporaryDirectory(prefix="codered_vmaf_") as td:
        vmaf_json = Path(td) / "vmaf.json"
        dist_input = encoded_path
        if enc_meta["duration_s"] > ref_meta["duration_s"] + 0.3:
            aligned_dist = Path(td) / f"aligned_{encoded_path.name}"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-i", str(encoded_path),
                    "-t", str(ref_meta["duration_s"]), "-c:v", "copy", "-an", str(aligned_dist),
                ],
                check=True,
            )
            dist_input = aligned_dist

        cmd = build_libvmaf_command(
            encoded=str(dist_input),
            reference=str(ref_path),
            fps=fps,
            vmaf_json_out=str(vmaf_json),
        )
        proc = subprocess.run(list(cmd), capture_output=True, text=True)
        if proc.returncode != 0 or not vmaf_json.exists():
            raise RuntimeError(f"ERR_LIBVMAF_EXEC_FAILED: rc={proc.returncode} err={proc.stderr[-600:]}")
        raw_log = json.loads(vmaf_json.read_text(encoding="utf-8"))
        parsed = parse_libvmaf_json(raw_log)
        if parsed is None:
            raise RuntimeError("ERR_LIBVMAF_UNPARSEABLE: missing pooled_metrics.vmaf.mean")
        vmaf_val = float(parsed)
        min_val = vmaf_val
        try:
            min_val = float(raw_log["pooled_metrics"]["vmaf"]["min"])
        except Exception:
            pass
        return {
            "vmaf": round(vmaf_val, 3),
            "vmaf_min_frame": round(min_val, 3),
            "ref_path": str(ref_path),
            "ref_duration_s": ref_meta["duration_s"],
        }


def measure_video_artifact(encoded_path: Path, ref_path: Path | None = None, require_vmaf: bool = True) -> dict:
    meta = _vm_probe_stream(encoded_path)
    if not meta["has_audio"]:
        raise RuntimeError(f"ERR_NO_AUDIO_STREAM: {encoded_path}")
    speech = _vm_measure_speech(encoded_path)
    vmaf_info = {}
    resolved_ref = ref_path if ref_path is not None else encoded_path.with_name(f"{encoded_path.stem}_ref.mkv")
    if require_vmaf:
        vmaf_info = _vm_measure_vmaf(encoded_path, resolved_ref, meta["fps"])
    return {
        "path": str(encoded_path),
        **meta,
        **vmaf_info,
        **speech,
    }


def main(argv=None) -> int:
    parser = _vm_argparse.ArgumentParser(description="codered fail-closed video VMAF & Silero/spectral speech CLI")
    parser.add_argument("--short", help="Encoded Short MP4 path")
    parser.add_argument("--long", help="Encoded Long MP4 path")
    parser.add_argument("--short-ref", dest="short_ref", help="Lossless Short reference MKV path")
    parser.add_argument("--long-ref", dest="long_ref", help="Lossless Long reference MKV path")
    parser.add_argument("--clip", help="Single clip path for --clip --json mode")
    parser.add_argument("--out", help="Output video-metrics.json path")
    parser.add_argument("--json", action="store_true", help="Print JSON summary")
    args = parser.parse_args(argv)

    if args.clip:
        m = measure_video_artifact(Path(args.clip), require_vmaf=False)
        if args.json:
            print(json.dumps(m, indent=2))
        return 0 if m["speech_prob_max"] < float(SPEECH_PROB_MAX) else 1

    if not args.short or not args.long or not args.out:
        parser.error("--short, --long, and --out are required (or --clip)")

    short_path = Path(args.short)
    long_path = Path(args.long)
    short_ref = Path(args.short_ref) if args.short_ref else short_path.with_name(f"{short_path.stem}_ref.mkv")
    long_ref = Path(args.long_ref) if args.long_ref else long_path.with_name(f"{long_path.stem}_ref.mkv")

    short_metrics = measure_video_artifact(short_path, short_ref, require_vmaf=True)
    long_metrics = measure_video_artifact(long_path, long_ref, require_vmaf=True)

    failures = []
    for label, m in (("short", short_metrics), ("long", long_metrics)):
        if float(m["vmaf"]) < float(VMAF_MIN):
            failures.append(f"{label}.vmaf={m['vmaf']} < {VMAF_MIN}")
        if float(m["speech_prob_max"]) >= float(SPEECH_PROB_MAX):
            failures.append(f"{label}.speech_prob_max={m['speech_prob_max']} >= {SPEECH_PROB_MAX}")

    report = {
        "schema_version": "2026.12.1",
        "ok": len(failures) == 0,
        "thresholds": {"vmaf_min": float(VMAF_MIN), "speech_prob_max": float(SPEECH_PROB_MAX)},
        "short": short_metrics,
        "long": long_metrics,
        "failures": failures,
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "ok": report["ok"],
        "short": {"vmaf": short_metrics["vmaf"], "speech_prob_max": short_metrics["speech_prob_max"], "speech_mode": short_metrics["speech_mode"]},
        "long": {"vmaf": long_metrics["vmaf"], "speech_prob_max": long_metrics["speech_prob_max"], "speech_mode": long_metrics["speech_mode"]},
        "failures": failures,
    }, indent=2))
    if failures:
        print(f"ERR_VIDEO_METRICS_BAR_FAILED: {failures}", file=_vm_sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
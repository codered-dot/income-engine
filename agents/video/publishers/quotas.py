"""Per-platform quota preflight rules from the 2026-12-17 super-agent blueprint.

Every function is deterministic and fail-closed. No network calls, no spend.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
DAILYMOTION_PAUSE = ROOT / "loop" / "dailymotion-pause.json"
DAILYMOTION_UNPAUSE_PROOF = ROOT / "state" / "dailymotion-unpause-proof.json"
EPISODE_HISTORY = ROOT / "state" / "episode-history.json"

LIMITS: dict[str, dict[str, Any]] = {
    "youtube": {
        "daily_inserts": 100,
        "daily_units": 10000,
        "endpoints": ["videos.insert", "thumbnails.set", "captions.insert"],
        "privacy_values": ["public", "unlisted"],
    },
    "tiktok": {
        "daily_posts": 25,
        "max_duration_sec": 600,
        "max_bytes": 1024 * 1024 * 1024,
        "api": "Content Posting API v2",
        "preflight_endpoint": "/v2/post/publish/creator_info/query/",
        "init_endpoint": "/v2/post/publish/video/init/",
    },
    "dailymotion": {
        "api": "Official OAuth2 Platform API",
        "flow": ["GET /file/upload", "POST binary", "POST /me/videos"],
        "one_file_per_day_after_pause": True,
    },
    "odysee": {
        "api": "lbrynet daemon JSON-RPC",
        "methods": ["stream_create", "publish"],
        "spend_fiat_usd": 0.0,
        "requires_earned_lbc": True,
    },
    "rumble": {
        "api_upload": False,
        "routes": ["MRSS_PARTNER_FEED", "RUMBLE_STUDIO_DROP_BUNDLE"],
        "staged_human_queue": True,
    },
}


def _num(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _parse_utc(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    return dt.astimezone(timezone.utc) if dt.tzinfo is not None else None


def _finite_number(value: Any) -> float | int | None:
    if value is None or value == "":
        return None
    try:
        text = str(value).strip().rstrip("%")
        n = float(text)
    except (TypeError, ValueError):
        return None
    if n != n or n in (float("inf"), float("-inf")):
        return None
    return int(n) if n.is_integer() else n


def _as_fraction(value: Any) -> float | int | None:
    n = _finite_number(value)
    if n is None:
        return None
    return n / 100.0 if n > 1 else n


def _js_clean_number(value: Any) -> Any:
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def _is_youtube_long_episode(ep: Any) -> bool:
    if not isinstance(ep, dict):
        return False
    platform = str(ep.get("platform") or ep.get("health_key") or "").lower()
    if platform == "youtube_long" or (platform == "youtube" and str(ep.get("kind") or "").lower() == "long"):
        return True
    platforms = ep.get("platforms") if isinstance(ep.get("platforms"), list) else (ep.get("published_platforms") if isinstance(ep.get("published_platforms"), list) else [])
    return "youtube_long" in [str(p).lower() for p in platforms]


def _average_view_percentage(ep: dict[str, Any]) -> float | int | None:
    metrics = ep.get("metrics") if isinstance(ep.get("metrics"), dict) else {}
    yt = ep.get("youtube_long") if isinstance(ep.get("youtube_long"), dict) else {}
    candidates = [
        ep.get("averageViewPercentage"), ep.get("average_view_percentage"), ep.get("avg_view_percentage"), ep.get("avd_pct"),
        ep.get("yt_long_avd_pct"), ep.get("avd_fraction"),
        metrics.get("averageViewPercentage"), metrics.get("average_view_percentage"), metrics.get("AVD"),
        metrics.get("avd"), metrics.get("avd_pct"), metrics.get("AVP"),
        yt.get("averageViewPercentage"), yt.get("avg_view_percentage"),
    ]
    for value in candidates:
        f = _as_fraction(value)
        if f is not None:
            return f
    return None


def _warnings_of(ep: dict[str, Any], channel_health: dict[str, Any] | None) -> float | int | None:
    metrics = ep.get("metrics") if isinstance(ep.get("metrics"), dict) else {}
    yt = ep.get("youtube_long") if isinstance(ep.get("youtube_long"), dict) else {}
    direct = None
    for value in (ep.get("reused_or_inauthentic_warnings"), ep.get("reusedOrInauthenticWarnings"), metrics.get("reused_or_inauthentic_warnings"), yt.get("reused_or_inauthentic_warnings")):
        n = _finite_number(value)
        if n is not None:
            direct = n
            break
    if direct is not None:
        return direct
    health = (channel_health or {}).get("platforms", {}).get("youtube_long", {}) if isinstance(channel_health, dict) else {}
    return _finite_number(health.get("reused_or_inauthentic_warnings"))


def episode_streak_sha256(*, episode_history: Any = None, channel_health: Any = None) -> str:
    """Mirror scripts/gates/verify-dailymotion-unpause.mjs episodeStreakSha256()."""
    raw = episode_history.get("episodes") if isinstance(episode_history, dict) else episode_history
    if not isinstance(raw, list):
        raw = []
    rows = [(ep, idx) for idx, ep in enumerate(raw) if _is_youtube_long_episode(ep)]

    def sort_key(pair: tuple[Any, int]) -> tuple[float, int]:
        ep, idx = pair
        ts = _parse_utc(ep.get("published_at_utc") or ep.get("published_at") or ep.get("at"))
        return (ts.timestamp() if ts else float("nan"), idx)

    rows_sorted = sorted(rows, key=sort_key)
    last = rows_sorted[-10:]
    ch_health = channel_health if isinstance(channel_health, dict) else {}
    channel_warnings = _finite_number(((ch_health.get("platforms") or {}).get("youtube_long") or {}).get("reused_or_inauthentic_warnings"))
    streak = []
    for ep, _idx in last:
        avd = _average_view_percentage(ep)
        warnings = _warnings_of(ep, channel_health)
        if warnings is None and channel_warnings is not None:
            warnings = channel_warnings
        streak.append({
            "episode_id": str(ep.get("episode_id") or ep.get("episode") or ep.get("slug") or ep.get("id") or ""),
            "published_at_utc": ep.get("published_at_utc") or ep.get("published_at") or ep.get("at") or None,
            "average_view_percentage": _js_clean_number(avd),
            "reused_or_inauthentic_warnings": _js_clean_number(warnings),
        })
    canonical = json.dumps(streak, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def dailymotion_unpause_proof(*, root: Path = ROOT, now: datetime | None = None) -> dict[str, Any]:
    """Q11 flag rule: upload_enabled stays false unless the proof file is valid.

    Requires state/dailymotion-unpause-proof.json with unpause_approved === true,
    verified_at_utc age <= 24h, and episode_streak_sha256 matching the Q11
    last-10 youtube_long streak hash (same algorithm as verify-dailymotion-unpause.mjs).
    """
    proof_path = root / "state" / "dailymotion-unpause-proof.json"
    history_path = root / "state" / "episode-history.json"
    health_path = root / "state" / "channel-health.json"
    errors: list[str] = []
    proof: dict[str, Any] | None = None
    if not proof_path.is_file():
        return {"ok": False, "valid": False, "errors": ["DAILYMOTION_UNPAUSE_PROOF_MISSING"], "proof": None}
    try:
        proof = json.loads(proof_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return {"ok": False, "valid": False, "errors": [f"DAILYMOTION_UNPAUSE_PROOF_UNREADABLE: {exc}"], "proof": None}
    if not isinstance(proof, dict):
        return {"ok": False, "valid": False, "errors": ["DAILYMOTION_UNPAUSE_PROOF_SHAPE"], "proof": None}
    if proof.get("unpause_approved") is not True:
        errors.append("DAILYMOTION_UNPAUSE_NOT_APPROVED")
    verified_at = _parse_utc(proof.get("verified_at_utc"))
    current = (now or datetime.now(timezone.utc))
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    if verified_at is None:
        errors.append("DAILYMOTION_UNPAUSE_TIME_INVALID")
    else:
        age_hours = (current - verified_at).total_seconds() / 3600.0
        if age_hours < -0.05 or age_hours > 24.0:
            errors.append(f"DAILYMOTION_UNPAUSE_PROOF_STALE: age {age_hours:.2f}h > 24h")
    history = None
    health = None
    if not history_path.is_file():
        errors.append("EPISODE_HISTORY_MISSING")
    else:
        try:
            history = json.loads(history_path.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"EPISODE_HISTORY_UNREADABLE: {exc}")
    if health_path.is_file():
        try:
            health = json.loads(health_path.read_text(encoding="utf-8"))
        except Exception:
            health = None
    expected_streak = episode_streak_sha256(episode_history=history, channel_health=health) if history is not None else None
    if expected_streak is None or proof.get("episode_streak_sha256") != expected_streak:
        errors.append("DAILYMOTION_UNPAUSE_STREAK_HASH_MISMATCH")
    gates = proof.get("gates")
    if isinstance(gates, dict):
        for key in ("gate_1_yt_retention_and_clean_streak", "gate_2_dm_api_upload_preflight", "gate_3_dm_topic_demand"):
            if not isinstance(gates.get(key), dict) or gates[key].get("ok") is not True:
                errors.append(f"{key}_NOT_OK")
    else:
        errors.append("DAILYMOTION_UNPAUSE_GATES_MISSING")
    return {"ok": len(errors) == 0, "valid": len(errors) == 0, "errors": errors, "proof": proof, "episode_streak_sha256": expected_streak}


def dailymotion_paused() -> bool:
    """Fail closed unless a valid, fresh Q11 unpause proof exists."""
    return not dailymotion_unpause_proof().get("valid", False)


def check_quota(platform: str, usage: dict[str, Any]) -> dict[str, Any]:
    """Validate a per-platform quota preflight payload. Returns ok/violations/route."""
    violations: list[dict[str, str]] = []
    usage = usage if isinstance(usage, dict) else {}
    route = None
    if platform not in LIMITS:
        return {"ok": False, "platform": platform, "route": None, "violations": [{"code": "QUOTA_PLATFORM_UNKNOWN", "message": f"unknown platform {platform!r}"}]}

    if platform == "youtube":
        inserts = _num(usage.get("inserts_today"))
        units = _num(usage.get("units_today"))
        if inserts is None or inserts < 0 or inserts > LIMITS["youtube"]["daily_inserts"]:
            violations.append({"code": "QUOTA_YOUTUBE_INSERTS", "message": f"inserts_today={usage.get('inserts_today')!r} outside 0..100"})
        if units is None or units < 0 or units > LIMITS["youtube"]["daily_units"]:
            violations.append({"code": "QUOTA_YOUTUBE_UNITS", "message": f"units_today={usage.get('units_today')!r} outside 0..10000"})
        privacy = usage.get("privacy_status")
        if privacy is not None and privacy not in LIMITS["youtube"]["privacy_values"]:
            violations.append({"code": "QUOTA_YOUTUBE_PRIVACY", "message": f"privacyStatus must be explicit public or unlisted, got {privacy!r}"})
        route = "OFFICIAL_YOUTUBE_DATA_API_V3"
    elif platform == "tiktok":
        posts = _num(usage.get("posts_today"))
        duration = _num(usage.get("duration_sec"))
        size = _num(usage.get("bytes"))
        if posts is None or posts < 0 or posts > LIMITS["tiktok"]["daily_posts"]:
            violations.append({"code": "QUOTA_TIKTOK_POSTS", "message": f"posts_today={usage.get('posts_today')!r} outside 0..25"})
        if duration is None or duration <= 0 or duration > LIMITS["tiktok"]["max_duration_sec"]:
            violations.append({"code": "QUOTA_TIKTOK_DURATION", "message": f"duration_sec={usage.get('duration_sec')!r} outside 0..600"})
        if size is None or size <= 0 or size > LIMITS["tiktok"]["max_bytes"]:
            violations.append({"code": "QUOTA_TIKTOK_BYTES", "message": f"bytes={usage.get('bytes')!r} outside 0..1 GiB"})
        if usage.get("watermark") is not False:
            violations.append({"code": "QUOTA_TIKTOK_WATERMARK", "message": "TikTok requires strict zero-watermark evidence (watermark=false)"})
        audit = str(usage.get("audit_status", "")).lower()
        if audit in ("audited", "approved"):
            route = "DIRECT_POST"
        elif audit in ("pending", "unaudited", "self_only"):
            route = "CREATOR_INBOX_DRAFT_OR_1TAP_HUMAN"
        else:
            violations.append({"code": "QUOTA_TIKTOK_AUDIT", "message": f"audit_status={usage.get('audit_status')!r} must be audited or pending/unaudited/self_only"})
    elif platform == "dailymotion":
        if dailymotion_paused():
            route = "STAGED_HUMAN_UPLOAD"
            proof_state = dailymotion_unpause_proof()
            return {"ok": True, "platform": platform, "route": route, "upload_enabled": False, "violations": [], "reason": "; ".join(proof_state.get("errors") or ["DAILYMOTION_APPEAL_PAUSED"]), "unpause_proof": proof_state}
        if usage.get("uploads_today", 0) not in (0, 1):
            violations.append({"code": "QUOTA_DAILYMOTION_DAILY", "message": "Dailymotion allows at most one file per 24h on this account"})
        route = "OFFICIAL_OAUTH2_PLATFORM_API"
    elif platform == "odysee":
        balance = _num(usage.get("balance_lbc"))
        min_fee = _num(usage.get("min_fee_lbc"))
        fiat = _num(usage.get("spend_fiat_usd", 0.0))
        if fiat is None or fiat != 0.0:
            violations.append({"code": "QUOTA_ODYSEE_FIAT_SPEND", "message": "Odysee must never spend fiat; $0 mandate"})
        if balance is None or min_fee is None or balance < 0 or min_fee < 0:
            violations.append({"code": "QUOTA_ODYSEE_LBC_EVIDENCE", "message": "balance_lbc and min_fee_lbc are required numeric evidence"})
        elif balance < min_fee:
            route = "STAGED_HUMAN_UPLOAD"
        else:
            route = "LBRYNET_JSON_RPC"
    elif platform == "rumble":
        if usage.get("api_upload") is True:
            violations.append({"code": "QUOTA_RUMBLE_NO_REST_API", "message": "Rumble has no open general self-serve REST upload API; use MRSS partner feed or Studio Drop Bundle"})
        route = "MRSS_PARTNER_FEED" if usage.get("mrss_enabled") is True else "RUMBLE_STUDIO_DROP_BUNDLE"
        if usage.get("copy_ready") is not True:
            violations.append({"code": "QUOTA_RUMBLE_BUNDLE_INCOMPLETE", "message": "Rumble Studio Drop Bundle requires copy-ready title/description/tags/thumbnail"})
    return {
        "ok": len(violations) == 0,
        "platform": platform,
        "route": route,
        "upload_enabled": len(violations) == 0 and route not in ("STAGED_HUMAN_UPLOAD", "RUMBLE_STUDIO_DROP_BUNDLE", "CREATOR_INBOX_DRAFT_OR_1TAP_HUMAN"),
        "violations": violations,
    }

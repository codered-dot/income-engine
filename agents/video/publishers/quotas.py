"""Per-platform quota preflight rules from the 2026-12-17 super-agent blueprint.

Every function is deterministic and fail-closed. No network calls, no spend.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
DAILYMOTION_PAUSE = ROOT / "loop" / "dailymotion-pause.json"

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


def dailymotion_paused() -> bool:
    try:
        data = json.loads(DAILYMOTION_PAUSE.read_text(encoding="utf-8"))
        return bool(data.get("paused") is True)
    except Exception:
        # Fail closed: missing/unreadable pause state means no Dailymotion upload.
        return True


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
            return {"ok": True, "platform": platform, "route": route, "upload_enabled": False, "violations": [], "reason": "DAILYMOTION_APPEAL_PAUSED"}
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

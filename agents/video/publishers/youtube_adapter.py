"""YouTube adapter — official Data API v3.

Flow: videos.insert -> thumbnails.set -> captions.insert (.srt markers).
Quotas: default 100 inserts/day and 10,000 general units/day.
HARD-NO-DELETE: videos.delete scope omitted; privacyStatus explicit.
"""
from __future__ import annotations

from typing import Any, Callable

from .base_adapter import PublishAdapter, guarded_transport, scopes_safe
from .quotas import LIMITS, check_quota

ENDPOINT_UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos?part=snippet,status"
ENDPOINT_THUMB = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set"
ENDPOINT_CAPTION = "https://www.googleapis.com/upload/youtube/v3/captions?part=snippet"
SAFE_SCOPES = ("https://www.googleapis.com/auth/youtube.upload",)


class YouTubeAdapter(PublishAdapter):
    platform = "youtube"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        errors: list[str] = []
        scopes = item.get("oauth_scopes", SAFE_SCOPES)
        scope_violations = scopes_safe(scopes)
        if scope_violations:
            errors.extend(v["message"] for v in scope_violations)
        privacy = item.get("privacy_status")
        if privacy not in LIMITS["youtube"]["privacy_values"]:
            errors.append("privacyStatus must be explicitly public or unlisted")
        for field in ("video_path", "title", "description"):
            if not isinstance(item.get(field), str) or not str(item.get(field)).strip():
                errors.append(f"{field} is required")
        if not isinstance(item.get("thumbnail_path"), str) or not str(item.get("thumbnail_path")).strip():
            errors.append("thumbnail_path is required (no auto-frame fallback)")
        usage = item.get("quota", {})
        q = check_quota("youtube", {
            "inserts_today": usage.get("inserts_today", -1),
            "units_today": usage.get("units_today", -1),
            "privacy_status": privacy,
        })
        if not q["ok"]:
            errors.extend(v["message"] for v in q["violations"])
        return {
            "ok": len(errors) == 0,
            "platform": "youtube",
            "route": "OFFICIAL_YOUTUBE_DATA_API_V3",
            "upload_enabled": len(errors) == 0,
            "steps": ["videos.insert", "thumbnails.set", "captions.insert"],
            "quota": q,
            "errors": errors,
            "oauth_scopes_checked": list(scopes) if isinstance(scopes, (list, tuple)) else [scopes],
        }

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | None = None) -> dict[str, Any]:
        pre = self.preflight(item)
        if not pre["ok"]:
            return {"ok": False, "platform": "youtube", "stage": "preflight", "errors": pre["errors"]}
        if transport is None:
            return {"ok": False, "platform": "youtube", "stage": "transport", "error": "NO_TRANSPORT"}
        body = {"snippet": {"title": item["title"], "description": item["description"]}, "status": {"privacyStatus": item["privacy_status"]}}
        inserted = guarded_transport(transport, "POST", ENDPOINT_UPLOAD, body=body)
        video_id = inserted.get("id") if isinstance(inserted, dict) else None
        if not video_id:
            return {"ok": False, "platform": "youtube", "stage": "videos.insert", "error": "NO_VIDEO_ID", "response": inserted}
        guarded_transport(transport, "POST", ENDPOINT_THUMB, body={"videoId": video_id, "thumbnail": item["thumbnail_path"]})
        guarded_transport(transport, "POST", ENDPOINT_CAPTION, body={"videoId": video_id, "srt": item.get("captions_srt", "")})
        receipt = self.record_receipt(
            video_id=str(video_id),
            video_sha256=str(item["video_sha256"]),
            ledger_path=ledger_path,
            url=str(item.get("external_url") or f"https://www.youtube.com/watch?v={video_id}"),
            external_id=str(video_id),
            item=item,
        )
        return {"ok": receipt["ok"], "platform": "youtube", "video_id": str(video_id), "receipt": receipt}

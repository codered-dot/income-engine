"""TikTok adapter — official Content Posting API v2.

Preflight: /v2/post/publish/creator_info/query/ -> /v2/post/publish/video/init/.
Limits: <= 10 min, <= 1 GB, <= 25/day, strict zero-watermark.
Unaudited/SELF_ONLY apps route to Creator Inbox Draft / 1-tap human publish.
"""
from __future__ import annotations

from typing import Any, Callable

from .base_adapter import PublishAdapter, guarded_transport
from .quotas import LIMITS, check_quota

CREATOR_INFO_URL = "https://open.tiktokapis.com/v2/post/publish/creator_info/query/"
VIDEO_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/video/init/"


class TikTokAdapter(PublishAdapter):
    platform = "tiktok"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        q = check_quota("tiktok", {
            "posts_today": item.get("posts_today", -1),
            "duration_sec": item.get("duration_sec", -1),
            "bytes": item.get("bytes", -1),
            "watermark": item.get("watermark", True),
            "audit_status": item.get("audit_status", ""),
        })
        errors = [v["message"] for v in q["violations"]]
        for field in ("title", "video_path", "thumbnail_path"):
            if not isinstance(item.get(field), str) or not str(item.get(field)).strip():
                errors.append(f"{field} is required")
        if item.get("watermark") is not False:
            errors.append("zero-watermark evidence is required")
        route = q["route"]
        direct = route == "DIRECT_POST" and not errors
        return {
            "ok": len(errors) == 0,
            "platform": "tiktok",
            "route": route,
            "upload_enabled": direct,
            "staged_human_publish": route == "CREATOR_INBOX_DRAFT_OR_1TAP_HUMAN",
            "preflight_endpoint": LIMITS["tiktok"]["preflight_endpoint"],
            "init_endpoint": LIMITS["tiktok"]["init_endpoint"],
            "quota": q,
            "errors": errors,
        }

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | None = None) -> dict[str, Any]:
        pre = self.preflight(item)
        if not pre["ok"]:
            return {"ok": False, "platform": "tiktok", "stage": "preflight", "errors": pre["errors"]}
        if not pre["upload_enabled"]:
            return {
                "ok": True,
                "platform": "tiktok",
                "state": "STAGED_HUMAN_UPLOAD",
                "route": pre["route"],
                "card": {
                    "platform": "tiktok",
                    "mode": "Creator Inbox Draft / 1-tap Human Publish",
                    "title": item.get("title"),
                    "video_path": item.get("video_path"),
                    "thumbnail_path": item.get("thumbnail_path"),
                    "reason": "app audit pending or SELF_ONLY; do not starve reach with private auto-posts",
                },
                "receipt": None,
            }
        if transport is None:
            return {"ok": False, "platform": "tiktok", "stage": "transport", "error": "NO_TRANSPORT"}
        creator = guarded_transport(transport, "POST", CREATOR_INFO_URL, body={})
        if not isinstance(creator, dict) or creator.get("error"):
            return {"ok": False, "platform": "tiktok", "stage": "creator_info", "response": creator}
        init = guarded_transport(transport, "POST", VIDEO_INIT_URL, body={
            "title": item["title"], "duration_sec": item["duration_sec"], "bytes": item["bytes"], "watermark": False,
        })
        publish_id = init.get("data", {}).get("publish_id") if isinstance(init, dict) else None
        if not publish_id:
            return {"ok": False, "platform": "tiktok", "stage": "video.init", "error": "NO_PUBLISH_ID", "response": init}
        receipt = self.record_receipt(
            video_id=str(publish_id),
            video_sha256=str(item["video_sha256"]),
            ledger_path=ledger_path,
            url=item.get("external_url"),
            external_id=str(publish_id),
            item=item,
        )
        return {"ok": receipt["ok"], "platform": "tiktok", "video_id": str(publish_id), "receipt": receipt}

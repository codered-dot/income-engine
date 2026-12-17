"""Dailymotion adapter — official OAuth2 Platform API.

Flow: GET /file/upload -> POST binary -> POST /me/videos with Dailymotion-unique
title/tags/channel + custom thumbnail_url.

Standing repo state: loop/dailymotion-pause.json pauses uploads until the appeal
is answered. While paused the adapter is fail-closed and routes to staged human
upload; it never uploads and never spends.
"""
from __future__ import annotations

from typing import Any, Callable

from .base_adapter import PublishAdapter, guarded_transport
from .quotas import LIMITS, check_quota, dailymotion_paused, dailymotion_unpause_proof

FILE_UPLOAD_URL = "https://api.dailymotion.com/file/upload"
ME_VIDEOS_URL = "https://api.dailymotion.com/me/videos"


class DailymotionAdapter(PublishAdapter):
    platform = "dailymotion"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        q = check_quota("dailymotion", {"uploads_today": item.get("uploads_today", 0)})
        errors = [v["message"] for v in q["violations"]]
        if dailymotion_paused():
            return {
                "ok": True,
                "platform": "dailymotion",
                "route": "STAGED_HUMAN_UPLOAD",
                "upload_enabled": False,
                "paused": True,
                "reason": q.get("reason", "DAILYMOTION_APPEAL_PAUSED"),
                "unpause_proof": dailymotion_unpause_proof(),
                "flow": LIMITS["dailymotion"]["flow"],
                "errors": [],
            }
        for field in ("title", "description", "thumbnail_path", "channel"):
            if not isinstance(item.get(field), str) or not str(item.get(field)).strip():
                errors.append(f"{field} is required")
        if not isinstance(item.get("tags"), list) or not item["tags"]:
            errors.append("Dailymotion-unique tags are required")
        return {
            "ok": len(errors) == 0,
            "platform": "dailymotion",
            "route": "OFFICIAL_OAUTH2_PLATFORM_API",
            "upload_enabled": len(errors) == 0,
            "paused": False,
            "flow": LIMITS["dailymotion"]["flow"],
            "quota": q,
            "errors": errors,
        }

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | None = None) -> dict[str, Any]:
        pre = self.preflight(item)
        if not pre["ok"]:
            return {"ok": False, "platform": "dailymotion", "stage": "preflight", "errors": pre["errors"]}
        if not pre["upload_enabled"]:
            return {
                "ok": True,
                "platform": "dailymotion",
                "state": "STAGED_HUMAN_UPLOAD",
                "route": pre["route"],
                "reason": pre.get("reason"),
                "receipt": None,
            }
        if transport is None:
            return {"ok": False, "platform": "dailymotion", "stage": "transport", "error": "NO_TRANSPORT"}
        slot = guarded_transport(transport, "GET", FILE_UPLOAD_URL)
        upload_url = slot.get("upload_url") if isinstance(slot, dict) else None
        if not upload_url:
            return {"ok": False, "platform": "dailymotion", "stage": "file.upload", "response": slot}
        binary = guarded_transport(transport, "POST", upload_url, body={"file": item.get("video_path")})
        uploaded_url = binary.get("url") if isinstance(binary, dict) else None
        if not uploaded_url:
            return {"ok": False, "platform": "dailymotion", "stage": "upload.binary", "response": binary}
        created = guarded_transport(transport, "POST", ME_VIDEOS_URL, body={
            "url": uploaded_url,
            "title": item["title"],
            "description": item["description"],
            "tags": item["tags"],
            "channel": item["channel"],
            "thumbnail_url": item["thumbnail_path"],
            "category": "games",
            "language": "en",
            "privacy": "public",
        })
        video_id = created.get("id") if isinstance(created, dict) else None
        if not video_id:
            return {"ok": False, "platform": "dailymotion", "stage": "me.videos", "response": created}
        receipt = self.record_receipt(
            video_id=str(video_id),
            video_sha256=str(item["video_sha256"]),
            ledger_path=ledger_path,
            url=str(item.get("external_url") or f"https://www.dailymotion.com/video/{video_id}"),
            external_id=str(video_id),
            item=item,
        )
        return {"ok": receipt["ok"], "platform": "dailymotion", "video_id": str(video_id), "receipt": receipt}

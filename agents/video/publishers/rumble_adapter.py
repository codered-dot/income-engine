"""Rumble adapter — compliant staging only, never DOM bots.

Rumble has no open general self-serve REST upload API. The adapter exports either
an MRSS Partner Feed entry (if enabled) or a complete Rumble Studio Drop Bundle
(1080p MP4 + Rumble-unique thumbnail + copy-ready title/description/tags) to the
1-tap human publish queue.
"""
from __future__ import annotations

from typing import Any, Callable

from .base_adapter import PublishAdapter
from .quotas import LIMITS, check_quota


class RumbleAdapter(PublishAdapter):
    platform = "rumble"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        copy_ready = all(isinstance(item.get(f), str) and str(item.get(f)).strip() for f in ("title", "description", "video_path", "thumbnail_path"))
        tags = item.get("tags")
        copy_ready = copy_ready and isinstance(tags, list) and len(tags) > 0
        q = check_quota("rumble", {
            "api_upload": item.get("api_upload", False),
            "mrss_enabled": item.get("mrss_enabled") is True,
            "copy_ready": copy_ready,
        })
        errors = [v["message"] for v in q["violations"]]
        return {
            "ok": len(errors) == 0,
            "platform": "rumble",
            "route": q["route"],
            "upload_enabled": False,  # staged only: no official API upload
            "staged_human_queue": True,
            "api_upload": False,
            "quota": q,
            "errors": errors,
        }

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | None = None) -> dict[str, Any]:
        pre = self.preflight(item)
        if not pre["ok"]:
            return {"ok": False, "platform": "rumble", "stage": "preflight", "errors": pre["errors"]}
        if pre["route"] == "MRSS_PARTNER_FEED":
            entry = {
                "route": "MRSS_PARTNER_FEED",
                "title": item["title"],
                "description": item["description"],
                "tags": item["tags"],
                "video_path": item["video_path"],
                "thumbnail_path": item["thumbnail_path"],
                "privacy": "public",
            }
            return {"ok": True, "platform": "rumble", "state": "STAGED_HUMAN_UPLOAD", "route": "MRSS_PARTNER_FEED", "mrss_entry": entry, "receipt": None}
        bundle = {
            "route": "RUMBLE_STUDIO_DROP_BUNDLE",
            "human_action": "1-tap Rumble Studio upload; no automated login or DOM bot",
            "video": {"path": item["video_path"], "resolution": item.get("resolution", "1080p")},
            "thumbnail": {"path": item["thumbnail_path"]},
            "copy_ready": {
                "title": item["title"],
                "description": item["description"],
                "tags": item["tags"],
            },
        }
        return {"ok": True, "platform": "rumble", "state": "STAGED_HUMAN_UPLOAD", "route": "RUMBLE_STUDIO_DROP_BUNDLE", "bundle": bundle, "receipt": None}

"""ToS-accurate per-platform publisher adapters (no delete method)."""
from .base_adapter import PublishAdapter, guarded_transport, manifest_safe, scopes_safe
from .dailymotion_adapter import DailymotionAdapter
from .odysee_adapter import OdyseeAdapter
from .rumble_adapter import RumbleAdapter
from .tiktok_adapter import TikTokAdapter
from .youtube_adapter import YouTubeAdapter

ADAPTERS = {
    "youtube": YouTubeAdapter,
    "tiktok": TikTokAdapter,
    "dailymotion": DailymotionAdapter,
    "odysee": OdyseeAdapter,
    "rumble": RumbleAdapter,
}

__all__ = [
    "ADAPTERS", "PublishAdapter", "YouTubeAdapter", "TikTokAdapter", "DailymotionAdapter",
    "OdyseeAdapter", "RumbleAdapter", "guarded_transport", "manifest_safe", "scopes_safe",
]

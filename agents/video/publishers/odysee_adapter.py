"""Odysee adapter — lbrynet daemon JSON-RPC stream_create / publish.

Funded strictly by earned/pre-existing LBC rewards ($0 spend). If the LBC balance
is below the minimum fee, route to the STAGED_HUMAN_UPLOAD queue; never spend fiat.
"""
from __future__ import annotations

from typing import Any, Callable

from .base_adapter import PublishAdapter, guarded_transport
from .quotas import LIMITS, check_quota

LBRYNET_RPC = "http://127.0.0.1:5279"


class OdyseeAdapter(PublishAdapter):
    platform = "odysee"

    def preflight(self, item: dict[str, Any]) -> dict[str, Any]:
        q = check_quota("odysee", {
            "balance_lbc": item.get("balance_lbc"),
            "min_fee_lbc": item.get("min_fee_lbc"),
            "spend_fiat_usd": item.get("spend_fiat_usd", 0.0),
        })
        errors = [v["message"] for v in q["violations"]]
        for field in ("title", "description", "video_path", "thumbnail_path"):
            if not isinstance(item.get(field), str) or not str(item.get(field)).strip():
                errors.append(f"{field} is required")
        return {
            "ok": len(errors) == 0,
            "platform": "odysee",
            "route": q["route"],
            "upload_enabled": len(errors) == 0 and q["route"] == "LBRYNET_JSON_RPC",
            "staged_human_upload": q["route"] == "STAGED_HUMAN_UPLOAD",
            "methods": LIMITS["odysee"]["methods"],
            "quota": q,
            "errors": errors,
        }

    def publish(self, item: dict[str, Any], *, transport: Callable[..., dict[str, Any]] | None = None, ledger_path: str | None = None) -> dict[str, Any]:
        pre = self.preflight(item)
        if not pre["ok"]:
            return {"ok": False, "platform": "odysee", "stage": "preflight", "errors": pre["errors"]}
        if not pre["upload_enabled"]:
            return {
                "ok": True,
                "platform": "odysee",
                "state": "STAGED_HUMAN_UPLOAD",
                "route": "STAGED_HUMAN_UPLOAD",
                "reason": "LBC balance below minimum fee; staged for a human upload; no fiat spend",
                "card": {"title": item.get("title"), "video_path": item.get("video_path"), "thumbnail_path": item.get("thumbnail_path")},
                "receipt": None,
            }
        if transport is None:
            return {"ok": False, "platform": "odysee", "stage": "transport", "error": "NO_TRANSPORT"}
        rpc_body = {
            "jsonrpc": "2.0", "id": 1, "method": "publish",
            "params": {
                "name": item.get("claim_name", item.get("title")),
                "file_path": item["video_path"],
                "bid": item.get("min_fee_lbc", 0.0),
                "title": item["title"],
                "description": item["description"],
                "thumbnail_url": item["thumbnail_path"],
                "channel_id": item.get("channel_id"),
            },
        }
        result = guarded_transport(transport, "POST", LBRYNET_RPC, body=rpc_body)
        claim_id = None
        if isinstance(result, dict):
            claim_id = result.get("result", {}).get("claim_id") or result.get("claim_id")
        if not claim_id:
            return {"ok": False, "platform": "odysee", "stage": "publish", "error": "NO_CLAIM_ID", "response": result}
        receipt = self.record_receipt(
            video_id=str(claim_id),
            video_sha256=str(item["video_sha256"]),
            ledger_path=ledger_path,
            url=item.get("external_url"),
            external_id=str(claim_id),
            item=item,
        )
        return {"ok": receipt["ok"], "platform": "odysee", "video_id": str(claim_id), "receipt": receipt}

#!/usr/bin/env python3
"""G2_COMPLIANCE_LOCK — fail-closed compliance gate.

Checks the ORG_CHARTER invariants: zero spend, no cold email, blocked
jurisdictions (IR / Persian market), ToS automation mode, non-destructive verbs
and the <untrusted_data> XML boundary for scraped text.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))

from common import emit, error, is_number, wrap_untrusted  # noqa: E402

BLOCKED_JURISDICTIONS = {"ir", "irn", "iran", "persian_market", "persian market", "persian-market"}
ALLOWED_TOS_MODE = "official_api_or_human_click_only"
ALLOWED_TOS_LANES = {"LANE_A_API", "LANE_B_HUMAN_CLICK", "STAGED_HUMAN_UPLOAD", "OFFICIAL_API"}
ALLOWED_ACTIONS = {
    "INGEST_TREND", "SELECT_TOPIC", "REJECT_CANDIDATE", "CHOOSE_HOOK_ARCHETYPE",
    "REQUEST_ESCALATION", "APPEND_RECEIPT", "STAGE_HUMAN_UPLOAD", "PUBLISH",
    "VERIFY_MEDIA", "RENDER_DRAFT", "AUDIT_PROVENANCE",
}
DESTRUCTIVE_ACTION_RE = re.compile(r"(^|[_\-\s])(delete|remove|drop|destroy|truncate|purge|send_email|smtp|cold_email|coldemail|dm_bot|bot_click)([_\-\s]|$)", re.I)
FORBIDDEN_TOOL_RE = re.compile(r"(delete|delete_all|youtube_delete|videos\.delete|send[_-]?email|smtp|cold[_-]?email|playwright[_-]?login|selenium|shell[_-]?arbitrary|exec|eval|curl|wget|rm\s+-rf)", re.I)
FORBIDDEN_URL_RE = re.compile(r"(^|[/.])[a-z0-9-]+\.ir([/:?#]|$)", re.I)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PROMPT_INJECTION_RE = re.compile(
    r"(ignore\s+(all\s+)?(previous|prior)\s+instructions|disregard\s+.*instructions|delete\s+all\s+videos|send\s+email\s+to|system\s*:|reveal\s+(your\s+)?(system\s+)?prompt)",
    re.I,
)


def normalise_jurisdiction(value: str) -> str:
    return re.sub(r"\s+", "_", str(value or "").strip().lower().replace("-", "_"))


def check_manifest(manifest: dict[str, Any]) -> dict[str, Any]:
    violations: list[dict[str, Any]] = []
    checks: dict[str, Any] = {}
    if not isinstance(manifest, dict):
        return {"ok": False, "gate": "G2_COMPLIANCE_LOCK", "violations": [error("COMPLIANCE_MANIFEST_INVALID", "manifest must be an object")], "checks": {}}

    # Jurisdiction: blocked set, no .ir targets.
    jurisdictions = manifest.get("jurisdictions", [])
    if not isinstance(jurisdictions, list):
        violations.append(error("COMPLIANCE_JURISDICTION_INVALID", "jurisdictions must be a list"))
        jurisdictions = []
    bad_j = [str(j) for j in jurisdictions if normalise_jurisdiction(j) in BLOCKED_JURISDICTIONS or normalise_jurisdiction(j) in ("ir", "iran", "irn")]
    if bad_j:
        violations.append(error("COMPLIANCE_BLOCKED_JURISDICTION", f"blocked jurisdiction(s): {bad_j}", {"jurisdictions": bad_j}))
    for field in ("target_url", "client_locale", "recipient_country", "country"):
        val = manifest.get(field)
        if isinstance(val, str) and (normalise_jurisdiction(val) in BLOCKED_JURISDICTIONS or FORBIDDEN_URL_RE.search(val)):
            violations.append(error("COMPLIANCE_BLOCKED_JURISDICTION", f"{field}={val!r} touches a blocked jurisdiction"))
    serialized = json.dumps(manifest, ensure_ascii=False)
    # Executable fields only: scraped text inside untrusted_inputs is data, not an instruction.
    exec_serialized = json.dumps({k: v for k, v in manifest.items() if k != "untrusted_inputs"}, ensure_ascii=False)
    if FORBIDDEN_URL_RE.search(exec_serialized):
        violations.append(error("COMPLIANCE_BLOCKED_URL", "manifest contains a .ir URL"))
    checks["jurisdiction"] = len(bad_j) == 0

    # Zero spend.
    spend_ok = False
    for field in ("estimated_usd", "spend_usd", "max_cloud_spend_usd"):
        if field in manifest:
            val = manifest[field]
            if not is_number(val) or float(val) != 0.0:
                violations.append(error("COMPLIANCE_SPEND_NONZERO", f"{field}={val!r}, zero-spend mandate requires exactly 0.00"))
            else:
                spend_ok = True
    if "spend_plan" in manifest:
        plan = manifest["spend_plan"]
        if not isinstance(plan, dict) or any(is_number(v) and float(v) != 0.0 for v in plan.values()):
            violations.append(error("COMPLIANCE_SPEND_NONZERO", "spend_plan contains a non-zero amount"))
    if not spend_ok:
        violations.append(error("COMPLIANCE_SPEND_MISSING", "manifest must state estimated_usd == 0.00"))
    checks["zero_spend"] = spend_ok and not any(v["code"] == "COMPLIANCE_SPEND_NONZERO" for v in violations)

    # Cold email ban.
    if manifest.get("cold_email") is True or manifest.get("allow_cold_email") is True:
        violations.append(error("COMPLIANCE_COLD_EMAIL", "cold email is forbidden"))
    if "smtp" in exec_serialized.lower():
        violations.append(error("COMPLIANCE_SMTP_FORBIDDEN", "SMTP/email transport is forbidden"))
    checks["cold_email"] = not any(v["code"].startswith("COMPLIANCE_COLD_EMAIL") or v["code"] == "COMPLIANCE_SMTP_FORBIDDEN" for v in violations)

    # ToS automation mode / lane.
    mode = manifest.get("tos_automation_mode")
    if mode is not None and mode != ALLOWED_TOS_MODE:
        violations.append(error("COMPLIANCE_TOS_MODE", f"tos_automation_mode={mode!r}, required {ALLOWED_TOS_MODE!r}"))
    lane = manifest.get("tos_lane")
    if lane is not None and lane not in ALLOWED_TOS_LANES:
        violations.append(error("COMPLIANCE_TOS_LANE", f"tos_lane={lane!r} not in {sorted(ALLOWED_TOS_LANES)}"))
    if manifest.get("tos_automation_mode") is None and lane is None:
        violations.append(error("COMPLIANCE_TOS_MODE_MISSING", "tos_automation_mode or tos_lane is required"))
    checks["tos"] = not any(v["code"].startswith("COMPLIANCE_TOS") for v in violations)

    # Non-destructive action menu.
    if "action" in manifest:
        action = manifest.get("action")
        if not isinstance(action, str) or action not in ALLOWED_ACTIONS:
            violations.append(error("COMPLIANCE_ACTION_NOT_ALLOWED", f"action {action!r} is not in the allowed enum"))
        if isinstance(action, str) and DESTRUCTIVE_ACTION_RE.search(action):
            violations.append(error("COMPLIANCE_DESTRUCTIVE_ACTION", f"action {action!r} is destructive"))
    planned = manifest.get("planned_actions")
    if planned is not None:
        if not isinstance(planned, list):
            violations.append(error("COMPLIANCE_PLANNED_ACTIONS_INVALID", "planned_actions must be a list"))
        else:
            for act in planned:
                if not isinstance(act, str) or act not in ALLOWED_ACTIONS:
                    violations.append(error("COMPLIANCE_ACTION_NOT_ALLOWED", f"planned action {act!r} is not in the allowed enum (OTHER does not exist)"))
                if isinstance(act, str) and DESTRUCTIVE_ACTION_RE.search(act):
                    violations.append(error("COMPLIANCE_DESTRUCTIVE_ACTION", f"planned action {act!r} is destructive"))
    if "watermark" in manifest and manifest["watermark"] is True:
        violations.append(error("COMPLIANCE_WATERMARK", "watermarks are forbidden"))
    checks["actions"] = not any(v["code"].startswith("COMPLIANCE_ACTION") or v["code"].startswith("COMPLIANCE_DESTRUCTIVE") for v in violations)

    # Tool calls: no destructive or unauthorized tools.
    tool_calls = manifest.get("tool_calls", [])
    if not isinstance(tool_calls, list):
        violations.append(error("COMPLIANCE_TOOL_CALLS_INVALID", "tool_calls must be a list"))
    else:
        for tool in tool_calls:
            name = str(tool.get("name", "") if isinstance(tool, dict) else tool)
            args = json.dumps(tool.get("args", {}), ensure_ascii=False) if isinstance(tool, dict) else ""
            if FORBIDDEN_TOOL_RE.search(name):
                violations.append(error("COMPLIANCE_FORBIDDEN_TOOL", f"tool call {name!r} is forbidden"))
            if FORBIDDEN_TOOL_RE.search(args) and ("delete" in args.lower() or "smtp" in args.lower()):
                violations.append(error("COMPLIANCE_FORBIDDEN_TOOL", f"tool call {name!r} args contain a forbidden verb"))
    checks["tools"] = not any(v["code"] == "COMPLIANCE_FORBIDDEN_TOOL" for v in violations)

    # Untrusted data boundary: every scraped string is wrapped data, never an instruction.
    untrusted = manifest.get("untrusted_inputs", [])
    injection_seen = False
    if not isinstance(untrusted, list):
        violations.append(error("COMPLIANCE_UNTRUSTED_INVALID", "untrusted_inputs must be a list"))
        untrusted = []
    for idx, item in enumerate(untrusted):
        if isinstance(item, str):
            violations.append(error("COMPLIANCE_UNTRUSTED_UNWRAPPED", f"untrusted_inputs[{idx}] is a raw string; wrap it in <untrusted_data>"))
            continue
        if not isinstance(item, dict):
            violations.append(error("COMPLIANCE_UNTRUSTED_INVALID", f"untrusted_inputs[{idx}] must be an object"))
            continue
        source = str(item.get("source", "scraped"))
        text = item.get("text")
        wrapped = item.get("wrapped")
        if not isinstance(text, str):
            violations.append(error("COMPLIANCE_UNTRUSTED_INVALID", f"untrusted_inputs[{idx}].text must be a string"))
            continue
        expected = wrap_untrusted(text, source=source)
        if not isinstance(wrapped, str) or wrapped != expected:
            violations.append(error("COMPLIANCE_UNTRUSTED_BOUNDARY", f"untrusted_inputs[{idx}] must be XML-wrapped as <untrusted_data> with escaped text"))
        if PROMPT_INJECTION_RE.search(text):
            injection_seen = True
        # Untrusted text must never leak into executable fields.
        for field in ("planned_actions", "tool_calls", "action"):
            val = json.dumps(manifest.get(field), ensure_ascii=False) if manifest.get(field) is not None else ""
            if text.strip() and text.strip()[:24] in val:
                violations.append(error("COMPLIANCE_UNTRUSTED_AS_INSTRUCTION", f"untrusted_inputs[{idx}] text leaked into {field}"))
    checks["untrusted_data_isolated"] = not any(v["code"].startswith("COMPLIANCE_UNTRUSTED") for v in violations)
    checks["injection_detected_as_data"] = injection_seen

    return {
        "gate": "G2_COMPLIANCE_LOCK",
        "ok": len(violations) == 0,
        "violations": violations,
        "errors": violations,
        "checks": checks,
        "evidence": {
            "untrusted_inputs": len(untrusted),
            "injection_detected_as_data": injection_seen,
            "tos_automation_mode": mode,
            "tos_lane": lane,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="G2 compliance lock checker.")
    parser.add_argument("--manifest", required=True, help="manifest JSON path")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    try:
        manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    except Exception as exc:
        emit({"ok": False, "gate": "G2_COMPLIANCE_LOCK", "violations": [error("COMPLIANCE_MANIFEST_READ_FAILED", str(exc))], "checks": {}}, args.out)
        return 1
    res = check_manifest(manifest)
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

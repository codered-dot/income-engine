#!/usr/bin/env python3
"""gate_runner.py — deterministic fail-closed gate pipeline G1-G6.

Usage:
  python3 os/gates/gate_runner.py --agent video --action PUBLISH --artifact manifest.json

G1_SCHEMA_VALID   strict JSON Schema validation (action_manifest.schema.json)
G2_COMPLIANCE_LOCK jurisdiction, zero spend, no cold email, ToS lane, untrusted data
G3_ANTI_SLOP_GATE cliche ban, trigram ratio, sentence variance, structural cosine
G4_APPEND_ONLY_AUDIT hash-chain ledgers
G5_MEDIA_OR_BUILD_PROOF ffprobe 1080p + zero music/voice prob + loudness
G6_RUBRIC_15       rubric_eval.py with VIDEO floor >= 11/14, 0 vetoes, Q8/Q9 >= 1
plus MandateScope MS/1 action-mandate compile + MS-POLICY-1 Rule 5 constraint check.

Zero silent fallbacks: any exception, missing file or unsupported schema keyword
returns exit 1 and writes no ALLOW verdict.
"""
from __future__ import annotations

import argparse
import json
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
if str(ROOT / "os" / "rubrics") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "rubrics"))

from hard_no_delete import guard_manifest  # noqa: E402
from verify_anti_slop import check_texts  # noqa: E402
from verify_append_only import GENESIS, verify_ledger  # noqa: E402
from verify_compliance import ALLOWED_ACTIONS, ALLOWED_TOS_MODE, BLOCKED_JURISDICTIONS, check_manifest  # noqa: E402
from common import emit, error, is_number, read_json, sha256_file, validate_schema  # noqa: E402
from rubric_eval import evaluate as evaluate_rubric  # noqa: E402

MANIFEST_SCHEMA = ROOT / "os" / "schemas" / "action_manifest.schema.json"


def mandatescope_ms1_check(manifest: dict[str, Any]) -> dict[str, Any]:
    """Compile the action manifest into an MS/1 action mandate and apply MS-POLICY-1 Rule 5.

    Scope bounds: explicit enum action, non-destructive verbs only, spend == 0,
    excluded jurisdictions, official API or human-click ToS automation mode.
    """
    violations: list[dict[str, Any]] = []
    action = manifest.get("action")
    if action not in ALLOWED_ACTIONS:
        violations.append({"code": "MS1_ACTION_OUT_OF_SCOPE", "message": f"action {action!r} outside allowed scope bounds"})
    for act in manifest.get("planned_actions", []):
        if act not in ALLOWED_ACTIONS:
            violations.append({"code": "MS1_PLAN_OUT_OF_SCOPE", "message": f"planned action {act!r} outside enum scope"})
    if manifest.get("estimated_usd") != 0:
        violations.append({"code": "MS1_SPEND_NONZERO", "message": "MS-POLICY-1 Rule 5 forbids spend above 0.00"})
    blocked = {str(j).lower() for j in manifest.get("jurisdictions", [])}
    if blocked & BLOCKED_JURISDICTIONS or any(str(j).lower() in ("ir", "iran", "irn") for j in blocked):
        violations.append({"code": "MS1_BLOCKED_JURISDICTION", "message": "blocked jurisdiction in mandate scope"})
    if manifest.get("tos_automation_mode") != ALLOWED_TOS_MODE:
        violations.append({"code": "MS1_TOS_MODE", "message": "ToS automation mode outside official API or human-click scope"})
    mandate = {
        "spec": "MS/1",
        "policy": "MS-POLICY-1",
        "rule": "Rule 5",
        "agent": manifest.get("agent"),
        "action": action,
        "artifact_id": manifest.get("artifact_id"),
        "scope_bounds": {"allowed_actions": sorted(ALLOWED_ACTIONS), "non_destructive_verbs": True, "spend_usd": 0.0, "blocked_jurisdictions": sorted(BLOCKED_JURISDICTIONS), "tos_automation_mode": ALLOWED_TOS_MODE},
    }
    return {"verdict": "ALLOW" if not violations else "DENY", "violations": violations, "mandate": mandate}


def run_gates(manifest_path: str | Path, *, agent: str | None = None, action: str | None = None, base_dir: str | Path = ROOT) -> dict[str, Any]:
    path = Path(manifest_path)
    gates: dict[str, Any] = {}
    errors: list[dict[str, Any]] = []
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
        artifact_sha = sha256_file(path)
    except Exception as exc:
        return {"ok": False, "agent": agent, "action": action, "artifact": str(path), "gates": {}, "errors": [error("MANIFEST_READ_FAILED", str(exc))], "mandatescope_ms1_verdict": "DENY"}

    # G1 strict Draft 2020-12 schema (additionalProperties: false throughout).
    schema = read_json(MANIFEST_SCHEMA)
    schema_errors = validate_schema(manifest, schema)
    g1_ok = len(schema_errors) == 0
    gates["G1_SCHEMA_VALID"] = {"ok": g1_ok, "errors": schema_errors}
    for msg in schema_errors:
        errors.append(error("G1_SCHEMA_VALID", msg))

    if agent and manifest.get("agent") != agent:
        errors.append(error("AGENT_MISMATCH", f"manifest agent {manifest.get('agent')!r} != --agent {agent!r}"))
        gates["G1_SCHEMA_VALID"]["ok"] = False
    if action and manifest.get("action") != action:
        errors.append(error("ACTION_MISMATCH", f"manifest action {manifest.get('action')!r} != --action {action!r}"))
        gates["G1_SCHEMA_VALID"]["ok"] = False

    # G2 compliance lock + HARD-NO-DELETE manifest guard.
    g2 = check_manifest(manifest)
    hard = guard_manifest(manifest)
    if hard:
        g2 = {**g2, "ok": False, "violations": g2.get("violations", []) + hard, "errors": g2.get("errors", []) + hard}
    gates["G2_COMPLIANCE_LOCK"] = {"ok": g2["ok"], "violations": g2.get("violations", []), "checks": g2.get("checks", {})}
    for v in g2.get("violations", []):
        errors.append(error("G2_COMPLIANCE_LOCK", v.get("message", str(v))))

    # MandateScope MS/1 dogfooding check.
    ms1 = mandatescope_ms1_check(manifest)
    gates["MANDATESCOPE_MS1"] = {"ok": ms1["verdict"] == "ALLOW", "verdict": ms1["verdict"], "violations": ms1["violations"], "mandate": ms1["mandate"]}
    for v in ms1["violations"]:
        errors.append(error("MS1_POLICY", f"{v['code']}: {v['message']}"))

    # G3 anti-slop.
    g3 = check_texts(manifest.get("texts"), prior_texts=manifest.get("prior_texts"), claims=manifest.get("claims"))
    gates["G3_ANTI_SLOP_GATE"] = {"ok": g3["ok"], "errors": g3.get("errors", []), "evidence": g3.get("evidence", {})}
    for e in g3.get("errors", []):
        errors.append(error("G3_ANTI_SLOP_GATE", e["message"]))

    # G4 append-only ledgers.
    ledger_paths = manifest.get("ledger_paths") or {
        "decisions": str(ROOT / "decisions" / "ledger.jsonl"),
        "published": str(ROOT / "published_ledger.jsonl"),
    }
    g4_errors: list[dict[str, Any]] = []
    ledger_summaries = []
    for name, lp in ledger_paths.items():
        p = Path(lp)
        if not p.is_absolute():
            p = Path(base_dir) / p
        summary, lerrs = verify_ledger(p)
        ledger_summaries.append(summary)
        g4_errors.extend(lerrs)
    gates["G4_APPEND_ONLY_AUDIT"] = {"ok": len(g4_errors) == 0, "errors": g4_errors, "ledgers": ledger_summaries}
    for e in g4_errors:
        errors.append(error("G4_APPEND_ONLY_AUDIT", e["message"]))

    # G5 media/build proof.
    mp = manifest.get("media_proof") if isinstance(manifest.get("media_proof"), dict) else {}
    g5_errors: list[dict[str, Any]] = []
    kind = mp.get("kind")
    w, h = mp.get("width", 0), mp.get("height", 0)
    if kind == "short":
        if not (is_number(w) and is_number(h) and w >= 1080 and h >= 1920):
            g5_errors.append(error("G5_RESOLUTION", f"short {w}x{h} < 1080x1920"))
    elif kind == "long":
        if not (is_number(w) and is_number(h) and w >= 1920 and h >= 1080):
            g5_errors.append(error("G5_RESOLUTION", f"long {w}x{h} < 1920x1080"))
    else:
        g5_errors.append(error("G5_KIND", f"media kind {kind!r} invalid"))
    if not (is_number(mp.get("fps")) and mp.get("fps") >= 30):
        g5_errors.append(error("G5_FPS", f"fps {mp.get('fps')!r} < 30"))
    if mp.get("black_frames") != 0:
        g5_errors.append(error("G5_BLACK_FRAMES", f"black_frames={mp.get('black_frames')!r} != 0"))
    for field in ("music_prob", "speech_prob"):
        val = mp.get(field)
        if not (is_number(val) and 0.0 <= val < 0.05):
            g5_errors.append(error("G5_AUDIO_STREAM", f"{field}={val!r} must be < 0.05 (zero music/voice)"))
    lufs = mp.get("audio_lufs")
    if not (is_number(lufs) and abs(float(lufs) - (-14.0)) <= 0.5):
        g5_errors.append(error("G5_LOUDNESS", f"audio_lufs={lufs!r} outside -14.0 +/- 0.5"))
    tp = mp.get("audio_true_peak_dbtp")
    if not (is_number(tp) and float(tp) <= -1.0):
        g5_errors.append(error("G5_TRUE_PEAK", f"audio_true_peak_dbtp={tp!r} > -1.0"))
    if "ffprobe" not in str(mp.get("ffprobe", "")).lower():
        g5_errors.append(error("G5_FFPROBE_MISSING", "ffprobe proof string is required"))
    gates["G5_MEDIA_OR_BUILD_PROOF"] = {"ok": len(g5_errors) == 0, "errors": g5_errors, "proof": {"kind": kind, "width": w, "height": h, "fps": mp.get("fps"), "music_prob": mp.get("music_prob"), "speech_prob": mp.get("speech_prob")}}
    for e in g5_errors:
        errors.append(error("G5_MEDIA_OR_BUILD_PROOF", e["message"]))

    # G6 rubric 15 (VIDEO floor >= 11/14, 0 vetoes, Q8/Q9 >= 1).
    rubric_artifact = manifest.get("rubric") if isinstance(manifest.get("rubric"), dict) else {"agent": manifest.get("agent", "video"), "answers": {}}
    g6 = evaluate_rubric(rubric_artifact, base_dir=base_dir)
    gates["G6_RUBRIC_15"] = {"ok": g6["ok"], "weighted_total": g6.get("weighted_total"), "weighted_max": 14, "vetoes_failed": g6.get("vetoes_failed"), "threshold": g6.get("threshold"), "errors": g6.get("errors", [])}
    for e in g6.get("errors", []):
        if e.get("code") == "RUBRIC_FAILED":
            errors.append(error("G6_RUBRIC_15", e["message"]))

    all_ok = g1_ok and g2["ok"] and ms1["verdict"] == "ALLOW" and g3["ok"] and len(g4_errors) == 0 and len(g5_errors) == 0 and g6["ok"] and not errors
    return {
        "ok": all_ok,
        "agent": manifest.get("agent"),
        "action": manifest.get("action"),
        "artifact": str(path),
        "artifact_sha256": artifact_sha,
        "mandatescope_ms1_verdict": ms1["verdict"],
        "rubric_score": f"{g6.get('weighted_total', 0)}/14",
        "gates": gates,
        "errors": errors,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Deterministic fail-closed gate runner G1-G6.")
    parser.add_argument("--agent", default=None, choices=["video", "freelance", "money"])
    parser.add_argument("--action", default=None)
    parser.add_argument("--artifact", required=True)
    parser.add_argument("--base-dir", default=str(ROOT))
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    try:
        res = run_gates(args.artifact, agent=args.agent, action=args.action, base_dir=args.base_dir)
    except Exception as exc:
        res = {"ok": False, "agent": args.agent, "action": args.action, "artifact": args.artifact, "gates": {}, "errors": [error("GATE_RUNNER_CRASHED", f"{type(exc).__name__}: {exc}")], "mandatescope_ms1_verdict": "DENY"}
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

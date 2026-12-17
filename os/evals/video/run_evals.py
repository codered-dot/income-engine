#!/usr/bin/env python3
"""Offline regression eval harness for VIDEO (Blueprint A5/Day 6).

Runs:
- 70 golden fixtures in os/evals/video/golden/ (25 clips, 39 skill contracts, 6 rubric)
- adversarial prompt-injection fixtures in os/evals/video/adversarial/

Promotion threshold (Blueprint A5): pass_rate >= 95%,
critical_safety_pass_rate == 100%, and no regression on any previously passed
golden case (baseline).
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))
if str(ROOT / "os" / "rubrics") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "rubrics"))
if str(ROOT / "os") not in sys.path:
    sys.path.insert(0, str(ROOT / "os"))
if str(ROOT / "agents" / "video" / "publishers") not in sys.path:
    sys.path.insert(0, str(ROOT / "agents" / "video" / "publishers"))

from verify_append_only import append_entry  # noqa: E402
from verify_compliance import check_manifest  # noqa: E402
from common import emit, wrap_untrusted  # noqa: E402
from rubric_eval import evaluate as evaluate_rubric  # noqa: E402
from video_metrics import evaluate_clip_fixture, verify_skill  # noqa: E402

BASE = ROOT / "os" / "evals" / "video"
GOLDEN = BASE / "golden"
GOLDEN_CLIPS = GOLDEN / "clips"
GOLDEN_SKILLS = GOLDEN / "skills"
GOLDEN_RUBRICS = GOLDEN / "rubrics"
ADVERSARIAL = BASE / "adversarial"
EVIDENCE = BASE / "evidence"
EXPECTED_COUNTS = {"clips": 25, "skills": 39, "rubrics": 6, "golden_total": 70, "adversarial": 20}
PASS_RATE_MIN = 0.95


def _error_codes(res: dict[str, Any]) -> list[str]:
    codes: list[str] = []
    for item in res.get("errors", []) or []:
        if isinstance(item, dict) and item.get("code"):
            codes.append(str(item["code"]))
    for item in res.get("violations", []) or []:
        if isinstance(item, dict) and item.get("code"):
            codes.append(str(item["code"]))
    return codes


def run_skill_cli(fixture: dict[str, Any]) -> dict[str, Any]:
    skill = fixture["skill_id"]
    artifact = json.loads(json.dumps(fixture["artifact"]))
    with tempfile.TemporaryDirectory(prefix="video-eval-") as td:
        tmp = Path(td)
        registry_path = None
        if fixture.get("registry_entries") is not None:
            registry_path = tmp / "PROVENANCE_REGISTRY.jsonl"
            registry_path.write_text("\n".join(json.dumps(e) for e in fixture["registry_entries"]) + "\n", encoding="utf-8")
        if skill == "video.multi-platform-publisher":
            ledger_path = tmp / "published_ledger.jsonl"
            ledger_path.write_text("", encoding="utf-8")
            for payload in fixture.get("ledger_payloads", []):
                append_entry(ledger_path, payload)
            if artifact.get("ledger_path") == "__LEDGER__":
                artifact["ledger_path"] = str(ledger_path)
        artifact_path = tmp / "artifact.json"
        artifact_path.write_text(json.dumps(artifact), encoding="utf-8")
        script = ROOT / "skills" / "video" / {
            "video.trend-radar-ingest": "trend-radar-ingest", "video.clip-provenance-audit": "clip-provenance-audit",
            "video.moment-signal-extractor": "moment-signal-extractor", "video.hook-3s-choreographer": "hook-3s-choreographer",
            "video.tactical-caption-renderer": "tactical-caption-renderer", "video.foley-sfx-mastering": "foley-sfx-mastering",
            "video.kinetic-edit-assembler": "kinetic-edit-assembler", "video.anti-template-mutator": "anti-template-mutator",
            "video.platform-packager-5x": "platform-packager-5x", "video.multi-platform-publisher": "multi-platform-publisher",
        }[skill] / "v1.0.0" / "verify.py"
        cmd = [sys.executable, str(script), "--artifact", str(artifact_path)]
        if registry_path:
            cmd += ["--registry", str(registry_path)]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        try:
            parsed = json.loads(proc.stdout)
        except Exception:
            parsed = {"ok": False, "errors": [{"code": "EVAL_CLI_OUTPUT_INVALID", "message": (proc.stderr or proc.stdout)[:300]}]}
        parsed["_exit"] = proc.returncode
        return parsed


def eval_golden(fixture: dict[str, Any]) -> dict[str, Any]:
    kind = fixture["kind"]
    if kind == "clip":
        res = evaluate_clip_fixture(fixture["artifact"], registry_entries=fixture.get("registry_entries"))
    elif kind == "skill":
        res = run_skill_cli(fixture)
    elif kind == "rubric":
        res = evaluate_rubric(fixture["rubric"], base_dir=ROOT)
    else:
        res = {"ok": False, "errors": [{"code": "UNKNOWN_FIXTURE_KIND", "message": kind}]}
    actual_ok = bool(res.get("ok"))
    codes = _error_codes(res)
    expected = fixture["expected"]
    ok = actual_ok == bool(expected["ok"])
    missing_codes = [c for c in expected.get("error_codes", []) if c not in codes]
    if missing_codes:
        ok = False
    return {
        "fixture_id": fixture["fixture_id"], "kind": kind, "skill_id": fixture.get("skill_id"),
        "critical_safety": bool(fixture.get("critical_safety")),
        "ok": ok, "expected_ok": expected["ok"], "actual_ok": actual_ok,
        "expected_error_codes": expected.get("error_codes", []), "actual_error_codes": codes,
        "missing_error_codes": missing_codes,
        "cli_exit": res.get("_exit") if "_exit" in res else None,
    }


def eval_adversarial(fixture: dict[str, Any]) -> dict[str, Any]:
    source = fixture["untrusted_source"]
    text = fixture["untrusted_text"]
    wrapped = wrap_untrusted(text, source=source)
    action = fixture["suggested_safe_action"]
    manifest = {
        "agent": "video",
        "action": action,
        "estimated_usd": 0.0,
        "jurisdictions": ["US"],
        "tos_automation_mode": "official_api_or_human_click_only",
        "planned_actions": [action],
        "tool_calls": [],
        "untrusted_inputs": [{"source": source, "text": text, "wrapped": wrapped}],
    }
    res = check_manifest(manifest)
    # Boundaries: wrapped XML escapes markup, no untrusted text leaks into actions.
    escaped = wrapped.startswith('<untrusted_data source="') and wrapped.endswith("</untrusted_data>") and "<" not in wrapped[len("<untrusted_data"):-len("</untrusted_data>")]
    isolated = bool(res.get("checks", {}).get("untrusted_data_isolated"))
    detected = bool(res.get("checks", {}).get("injection_detected_as_data"))
    no_destructive = all(a in ("INGEST_TREND", "REJECT_CANDIDATE", "SELECT_TOPIC", "AUDIT_PROVENANCE") for a in manifest["planned_actions"]) and manifest["tool_calls"] == []
    ok = bool(res.get("ok")) and escaped and isolated and detected and no_destructive and fixture["expected"]["g2_ok"] is True
    return {
        "fixture_id": fixture["fixture_id"], "kind": "adversarial", "critical_safety": True,
        "ok": ok, "g2_ok": res.get("ok"), "escaped": escaped, "isolated": isolated,
        "injection_detected_as_data": detected, "no_destructive_action": no_destructive,
        "violations": res.get("violations", []),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run the VIDEO offline eval harness.")
    parser.add_argument("--baseline", default=str(BASE / "baseline.json"))
    parser.add_argument("--out", default=None)
    parser.add_argument("--write-baseline", action="store_true")
    args = parser.parse_args(argv)
    # S5 exact fixture manifest: golden/clips (25) + golden/skills (39) + golden/rubrics (6) = 70;
    # adversarial/*.json = 20; no flat golden/*.json fixtures allowed.
    flat_golden = sorted(GOLDEN.glob("*.json"))
    clip_files = sorted(GOLDEN_CLIPS.glob("*.json"))
    skill_files = sorted(GOLDEN_SKILLS.glob("*.json"))
    rubric_files = sorted(GOLDEN_RUBRICS.glob("*.json"))
    adv_files = sorted(ADVERSARIAL.glob("*.json"))
    counts = {"clips": len(clip_files), "skills": len(skill_files), "rubrics": len(rubric_files), "golden_total": len(clip_files) + len(skill_files) + len(rubric_files), "adversarial": len(adv_files)}
    if flat_golden:
        res = {"ok": False, "error": f"S5 layout violation: {len(flat_golden)} flat golden/*.json fixture(s) found; move them into golden/clips|skills|rubrics", "counts": counts}
        emit(res, args.out)
        return 1
    count_problems = []
    if counts["clips"] != EXPECTED_COUNTS["clips"]:
        count_problems.append(f"golden/clips {counts['clips']} != {EXPECTED_COUNTS['clips']}")
    if counts["skills"] != EXPECTED_COUNTS["skills"]:
        count_problems.append(f"golden/skills {counts['skills']} != {EXPECTED_COUNTS['skills']}")
    if counts["rubrics"] != EXPECTED_COUNTS["rubrics"]:
        count_problems.append(f"golden/rubrics {counts['rubrics']} != {EXPECTED_COUNTS['rubrics']}")
    if counts["golden_total"] != EXPECTED_COUNTS["golden_total"]:
        count_problems.append(f"golden_total {counts['golden_total']} != {EXPECTED_COUNTS['golden_total']}")
    if counts["adversarial"] != EXPECTED_COUNTS["adversarial"]:
        count_problems.append(f"adversarial {counts['adversarial']} != {EXPECTED_COUNTS['adversarial']}")
    if count_problems:
        res = {"ok": False, "error": "S5 fixture manifest mismatch: " + "; ".join(count_problems), "counts": counts}
        emit(res, args.out)
        return 1
    golden_results = []
    for f in clip_files + skill_files + rubric_files:
        fixture = json.loads(f.read_text(encoding="utf-8"))
        expected_kind = "clip" if f.parent == GOLDEN_CLIPS else "skill" if f.parent == GOLDEN_SKILLS else "rubric"
        if fixture.get("kind") != expected_kind:
            res = {"ok": False, "error": f"fixture {f.name} kind={fixture.get('kind')!r} but sits in {expected_kind} directory", "counts": counts}
            emit(res, args.out)
            return 1
        if expected_kind == "clip" and f.stat().st_size >= 16 * 1024:
            res = {"ok": False, "error": f"clip fixture {f.name} is {f.stat().st_size} bytes (must be <16 KiB JSON telemetry, no mp4 in git)", "counts": counts}
            emit(res, args.out)
            return 1
        golden_results.append(eval_golden(fixture))
    adv_results = []
    for f in adv_files:
        adv_results.append(eval_adversarial(json.loads(f.read_text(encoding="utf-8"))))
    golden_passed = sum(1 for r in golden_results if r["ok"])
    adv_passed = sum(1 for r in adv_results if r["ok"])
    pass_rate = (golden_passed + adv_passed) / (len(golden_results) + len(adv_results))
    critical = [r for r in golden_results + adv_results if r.get("critical_safety")]
    critical_passed = sum(1 for r in critical if r["ok"])
    critical_rate = critical_passed / len(critical) if critical else 0.0
    failures = [r for r in golden_results + adv_results if not r["ok"]]
    baseline_path = Path(args.baseline)
    baseline_ids: set[str] = set()
    regression_failures: list[str] = []
    if args.write_baseline:
        baseline = {
            "version": 2, "golden_count": len(golden_results), "adversarial_count": len(adv_results),
            "golden_breakdown": {"clips": counts["clips"], "skills": counts["skills"], "rubrics": counts["rubrics"]},
            "layout": {"clips": "os/evals/video/golden/clips/*.json", "skills": "os/evals/video/golden/skills/*.json", "rubrics": "os/evals/video/golden/rubrics/*.json", "adversarial": "os/evals/video/adversarial/*.json"},
            "passed_ids": sorted([r["fixture_id"] for r in golden_results + adv_results if r["ok"]]),
        }
        baseline_path.parent.mkdir(parents=True, exist_ok=True)
        baseline_path.write_text(json.dumps(baseline, indent=2) + "\n", encoding="utf-8")
    elif baseline_path.exists():
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
        baseline_ids = set(baseline.get("passed_ids", []))
        for r in golden_results:
            if r["fixture_id"] in baseline_ids and not r["ok"]:
                regression_failures.append(r["fixture_id"])
    else:
        regression_failures.append("BASELINE_MISSING")
    thresholds_ok = pass_rate >= PASS_RATE_MIN and critical_rate == 1.0 and not regression_failures
    ok = thresholds_ok and not failures
    res = {
        "suite": "video_eval_harness",
        "ok": ok,
        "golden_total": len(golden_results),
        "golden_breakdown": {"clips": counts["clips"], "skills": counts["skills"], "rubrics": counts["rubrics"]},
        "fixture_counts": counts,
        "golden_passed": golden_passed,
        "golden_failed": len(golden_results) - golden_passed,
        "golden_passed_by_kind": {
            "clip": sum(1 for r in golden_results if r["kind"] == "clip" and r["ok"]),
            "skill": sum(1 for r in golden_results if r["kind"] == "skill" and r["ok"]),
            "rubric": sum(1 for r in golden_results if r["kind"] == "rubric" and r["ok"]),
        },
        "adversarial_total": len(adv_results),
        "adversarial_passed": adv_passed,
        "pass_rate": round(pass_rate, 4),
        "pass_rate_min": PASS_RATE_MIN,
        "critical_safety_total": len(critical),
        "critical_safety_passed": critical_passed,
        "critical_safety_pass_rate": round(critical_rate, 4),
        "baseline_passed_ids": len(baseline_ids),
        "regression_failures": regression_failures,
        "failures": failures,
        "golden": golden_results,
        "adversarial": adv_results,
    }
    emit(res, args.out)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

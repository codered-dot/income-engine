#!/usr/bin/env python3
"""rubric_eval.py — 15-question adversarial rubric with 14 weighted points.

Blueprint section D:
- Q1-Q6 and Q10 are binary INSTANT VETO questions.
- Q7-Q9 and Q11-Q15 are weighted: 2+2+2 + 2+2+2 + 1+1 = 14 points.
- VIDEO pass floor: >= 11/14, 0 hard vetoes, >= 1 point on Q8 and Q9.
- No self-attested yes: every question needs a verifiable pointer to a tool
  output or artifact hash. Missing or mismatched evidence gives 0 points or a
  failed veto.

Authoritative clarifications from the 2026-12-17 AI Studio answers (S1-S7 and
Q1-Q14) are recorded in adversarial_15.yaml (VMAF vmaf_v0.6.1 proof, JCS ledger
anchor, PROVENANCE_REGISTRY schema 2026.12.1, pinned Silero VAD v6.3 sha256,
Q3 rotation vocabulary, Q4 metadata limits, Q6 caption safe boxes, Q8
watermark checks, Q9 576 s / 618 s Long, Q13 dHash 8 + tiebreaker, Q14 cap 11,
S7 human publish queue). Scoring and the VIDEO floor (>= 11/14, 0 vetoes,
Q8 and Q9 >= 1 point) are unchanged.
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

from common import emit, error, is_sha256, sha256_file  # noqa: E402

QUESTIONS_PATH = ROOT / "os" / "rubrics" / "adversarial_15.yaml"
POINTER_RE = re.compile(r"^(artifact|tool)://[^\s#]+(#sha256:([0-9a-f]{64}))?$")
VETO_IDS = ("Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q10")
WEIGHTED_MAX = {"Q7": 2, "Q8": 2, "Q9": 2, "Q11": 2, "Q12": 2, "Q13": 2, "Q14": 1, "Q15": 1}
WEIGHTED_IDS = tuple(WEIGHTED_MAX.keys())


def load_questions(path: str | Path = QUESTIONS_PATH) -> dict[str, Any]:
    # File is valid YAML and valid JSON (YAML 1.2 is a superset of JSON).
    return json.loads(Path(path).read_text(encoding="utf-8"))


def verify_evidence(evidence: Any, *, base_dir: str | Path = ROOT) -> tuple[bool, list[str], dict[str, Any]]:
    """Return (ok, errors, record). An evidence pointer is mandatory."""
    if not isinstance(evidence, dict):
        return False, ["EVIDENCE_POINTER_MISSING"], {}
    pointer = evidence.get("pointer")
    # Reject self-attested yes before parsing the pointer.
    if evidence.get("self_attested") is True or str(evidence.get("value", "")).strip().lower() in ("yes", "true") or str(pointer).strip().lower() in ("yes", "true"):
        return False, ["EVIDENCE_SELF_ATTESTED_BANNED"], {"pointer": pointer}
    if not isinstance(pointer, str) or not pointer.strip():
        return False, ["EVIDENCE_POINTER_MISSING"], {}
    if not POINTER_RE.match(pointer):
        return False, ["EVIDENCE_POINTER_INVALID"], {"pointer": pointer}
    if not is_sha256(evidence.get("sha256")):
        m = re.search(r"#sha256:([0-9a-f]{64})$", pointer)
        if not m:
            return False, ["EVIDENCE_HASH_MISSING"], {"pointer": pointer}
        claimed_hash = m.group(1)
    else:
        claimed_hash = evidence["sha256"]
        m = re.search(r"#sha256:([0-9a-f]{64})$", pointer)
        if m and m.group(1) != claimed_hash:
            return False, ["EVIDENCE_HASH_MISMATCH"], {"pointer": pointer}
    base = Path(base_dir).resolve()
    path_value = evidence.get("output_path") or evidence.get("artifact_path")
    if path_value is None and pointer.startswith("artifact://"):
        path_value = pointer[len("artifact://"):].split("#", 1)[0]
    if not isinstance(path_value, str) or not path_value.strip():
        return False, ["EVIDENCE_POINTER_UNVERIFIABLE"], {"pointer": pointer}
    target = Path(path_value)
    if not target.is_absolute():
        target = base / target
    if not target.exists() or not target.is_file():
        return False, ["EVIDENCE_POINTER_FILE_MISSING"], {"pointer": pointer, "path": str(target)}
    actual = sha256_file(target)
    if actual != claimed_hash:
        return False, ["EVIDENCE_HASH_MISMATCH"], {"pointer": pointer, "claimed": claimed_hash, "actual": actual}
    return True, [], {"pointer": pointer, "artifact_path": str(path_value), "sha256": actual}


def evaluate(artifact: dict[str, Any], *, base_dir: str | Path = ROOT) -> dict[str, Any]:
    questions = load_questions()
    agent = str(artifact.get("agent", "video")).lower() if isinstance(artifact, dict) else "video"
    answers = artifact.get("answers") if isinstance(artifact, dict) else None
    errors: list[dict[str, Any]] = []
    if not isinstance(answers, dict):
        return {
            "rubric": "adversarial_15", "agent": agent, "ok": False, "pass": False,
            "weighted_total": 0, "weighted_max": 14, "threshold": 11,
            "vetoes_failed": list(VETO_IDS), "vetoes_passed": [],
            "evidence_pointers": [], "errors": [error("RUBRIC_ANSWERS_MISSING", "artifact.answers must be an object")],
        }
    veto_results: dict[str, bool] = {}
    weighted_scores: dict[str, int] = {}
    pointers: list[dict[str, Any]] = []
    pointer_keys = set()
    for qid in VETO_IDS + WEIGHTED_IDS:
        ans = answers.get(qid)
        if not isinstance(ans, dict):
            errors.append(error("RUBRIC_QUESTION_MISSING", f"{qid}: answer with evidence pointer is required"))
            if qid in VETO_IDS:
                veto_results[qid] = False
            else:
                weighted_scores[qid] = 0
            continue
        ev_ok, ev_errs, ev_rec = verify_evidence(ans.get("evidence"), base_dir=base_dir)
        for code in ev_errs:
            errors.append(error(code, f"{qid}: {code.lower().replace('_', ' ')}"))
        if ev_ok:
            key = (ev_rec["sha256"], ev_rec["pointer"])
            if key not in pointer_keys:
                pointer_keys.add(key)
                pointers.append(ev_rec)
        if qid in VETO_IDS:
            passed = ans.get("pass") is True and ev_ok
            if ans.get("pass") is True and not ev_ok:
                passed = False
                errors.append(error("RUBRIC_VETO_NOT_VERIFIED", f"{qid}: pass=true without verifiable evidence pointer is rejected"))
            elif ans.get("pass") is not True:
                errors.append(error("RUBRIC_VETO_FAILED", f"{qid}: hard veto failed or not answered"))
            veto_results[qid] = passed
        else:
            max_pts = WEIGHTED_MAX[qid]
            raw = ans.get("points")
            if not isinstance(raw, int) or isinstance(raw, bool) or raw < 0 or raw > max_pts:
                errors.append(error("RUBRIC_POINTS_INVALID", f"{qid}: points must be an integer 0..{max_pts}"))
                pts = 0
            elif not ev_ok:
                pts = 0
                errors.append(error("RUBRIC_POINTS_NOT_VERIFIED", f"{qid}: points={raw} rejected without verifiable evidence pointer"))
            else:
                pts = raw
            weighted_scores[qid] = pts
    vetoes_failed = [q for q in VETO_IDS if not veto_results.get(q, False)]
    weighted_total = sum(weighted_scores.values())
    floors = questions["pass_floors"]
    if agent == "video":
        floor = floors["VIDEO"]
        weighted_min = int(floor["weighted_min"])
        q8_min = int(floor["Q8_min"])
        q9_min = int(floor["Q9_min"])
    elif agent == "freelance":
        floor = floors["FREELANCE"]
        weighted_min = int(floor["weighted_min"])
        q8_min, q9_min = 0, 0
    elif agent == "money":
        floor = floors["MONEY"]
        weighted_min = int(floor["weighted_min"])
        q8_min, q9_min = 0, 0
    else:
        errors.append(error("RUBRIC_AGENT_UNKNOWN", f"agent {agent!r} has no pass floor"))
        weighted_min, q8_min, q9_min = 14, 1, 1
    extra_failures = []
    evidence_failures = [e for e in errors if e.get("code", "").startswith("EVIDENCE_") or e.get("code") in ("RUBRIC_POINTS_NOT_VERIFIED", "RUBRIC_POINTS_INVALID", "RUBRIC_VETO_NOT_VERIFIED", "RUBRIC_QUESTION_MISSING")]
    if evidence_failures:
        extra_failures.append(f"evidence pointer rule failed on {len(evidence_failures)} item(s)")
    if weighted_total < weighted_min:
        extra_failures.append(f"weighted {weighted_total}/14 < pass floor {weighted_min}/14")
    if vetoes_failed:
        extra_failures.append(f"hard veto failures: {vetoes_failed}")
    if agent == "video" and weighted_scores.get("Q8", 0) < q8_min:
        extra_failures.append(f"Q8={weighted_scores.get('Q8', 0)} < {q8_min}")
    if agent == "video" and weighted_scores.get("Q9", 0) < q9_min:
        extra_failures.append(f"Q9={weighted_scores.get('Q9', 0)} < {q9_min}")
    if agent == "freelance" and weighted_scores.get("Q7", 0) != 2:
        extra_failures.append("Q7 != 2/2")
    if agent == "money" and weighted_scores.get("Q12", 0) != 2:
        extra_failures.append("Q12 != 2/2")
    passed = not extra_failures
    return {
        "rubric": "adversarial_15",
        "rubric_version": questions.get("rubric_version"),
        "agent": agent,
        "ok": passed,
        "pass": passed,
        "weighted_total": weighted_total,
        "weighted_max": 14,
        "threshold": weighted_min,
        "veto_results": veto_results,
        "vetoes_failed": vetoes_failed,
        "vetoes_passed": [q for q in VETO_IDS if veto_results.get(q, False)],
        "weighted_scores": weighted_scores,
        "Q8": weighted_scores.get("Q8", 0),
        "Q9": weighted_scores.get("Q9", 0),
        "evidence_pointers": pointers,
        "errors": errors + [error("RUBRIC_FAILED", f) for f in extra_failures],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Evaluate the 15-question adversarial rubric.")
    parser.add_argument("--artifact", "--input", dest="artifact", required=True)
    parser.add_argument("--base-dir", default=str(ROOT))
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    try:
        art = json.loads(Path(args.artifact).read_text(encoding="utf-8"))
        res = evaluate(art, base_dir=args.base_dir)
    except Exception as exc:
        res = {"rubric": "adversarial_15", "ok": False, "pass": False, "weighted_total": 0, "weighted_max": 14, "errors": [error("RUBRIC_INPUT_FAILED", str(exc))], "evidence_pointers": []}
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

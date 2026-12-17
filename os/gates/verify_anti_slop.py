#!/usr/bin/env python3
"""G3_ANTI_SLOP_GATE.

Deterministic ban-list, repetition trigram ratio (>= 0.72), sentence-length
variance (std_dev >= 4.2 words), structural fingerprint cosine similarity
against the last 20 outputs (<= 0.78) and grounded-claim pointers.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import statistics
import sys
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))
if str(ROOT / "os" / "gates") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "gates"))

from common import emit, error  # noqa: E402

BANNED_PHRASES = [
    "delve",
    "testament",
    "game-changer",
    "game changer",
    "look no further",
    "in today's fast-paced",
]
BANNED_RE = [re.compile(r"\b" + re.escape(p) + r"\b" if " " not in p else re.escape(p), re.I) for p in BANNED_PHRASES]
MIN_UNIQUE_TRIGRAM_RATIO = 0.72
MIN_SENTENCE_STD_DEV = 4.2
MAX_STRUCTURAL_COSINE = 0.78


def sentences(text: str) -> list[str]:
    parts = [s.strip() for s in re.split(r"[.!?]+(?:\s+|$)", text) if s.strip()]
    return parts


def words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:'[a-z0-9]+)?", text.lower())


def unique_trigram_ratio(text: str) -> float:
    w = words(text)
    if len(w) < 3:
        return 0.0
    tri = [tuple(w[i:i + 3]) for i in range(len(w) - 2)]
    return len(set(tri)) / len(tri)


def structural_fingerprint(text: str) -> Counter[str]:
    return Counter(words(text))


def cosine_similarity(a: Counter[str], b: Counter[str]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(v * b.get(k, 0) for k, v in a.items())
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def clamp_prior(prior_texts: list[str] | None) -> list[str]:
    if not prior_texts:
        return []
    if not isinstance(prior_texts, list):
        raise ValueError("prior_texts must be a list")
    return [str(t) for t in prior_texts[-20:]]


def check_texts(texts: list[str], *, prior_texts: list[str] | None = None, claims: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    if not isinstance(texts, list) or not texts or not all(isinstance(t, str) and t.strip() for t in texts):
        return {"gate": "G3_ANTI_SLOP_GATE", "ok": False, "errors": [error("ANTISLOP_NO_TEXT", "at least one non-empty text field is required")], "evidence": {}}
    joined = "\n".join(texts)
    cliches: list[str] = []
    for pat, phrase in zip(BANNED_RE, BANNED_PHRASES):
        if pat.search(joined):
            cliches.append(phrase)
    if cliches:
        errors.append(error("ANTISLOP_CLICHE_FOUND", f"banned AI cliche(s): {cliches}", {"cliches": cliches}))

    trigram = unique_trigram_ratio(joined)
    if trigram < MIN_UNIQUE_TRIGRAM_RATIO:
        errors.append(error("ANTISLOP_REPETITION", f"unique_trigram_ratio {trigram:.3f} < {MIN_UNIQUE_TRIGRAM_RATIO}", {"unique_trigram_ratio": round(trigram, 4)}))

    sents = sentences(joined)
    word_counts = [len(words(s)) for s in sents]
    if len(word_counts) < 2:
        errors.append(error("ANTISLOP_SENTENCE_EVIDENCE", "need at least 2 sentences to verify std_dev >= 4.2 words"))
        std_dev = None
    else:
        std_dev = statistics.pstdev(word_counts)
        if std_dev < MIN_SENTENCE_STD_DEV:
            errors.append(error("ANTISLOP_UNIFORM_SENTENCES", f"sentence std_dev {std_dev:.2f} words < {MIN_SENTENCE_STD_DEV}", {"word_counts": word_counts, "std_dev": round(std_dev, 3)}))

    priors = clamp_prior(prior_texts)
    current_fp = structural_fingerprint(joined)
    max_cos = 0.0
    worst = None
    for idx, prior in enumerate(priors):
        cos = cosine_similarity(current_fp, structural_fingerprint(prior))
        if cos > max_cos:
            max_cos = cos
            worst = idx
    if max_cos > MAX_STRUCTURAL_COSINE:
        errors.append(error("ANTISLOP_STRUCTURAL_COSINE", f"structural cosine {max_cos:.3f} > {MAX_STRUCTURAL_COSINE} vs prior #{worst}", {"cosine": round(max_cos, 4), "prior_index": worst}))

    if claims is not None:
        if not isinstance(claims, list):
            errors.append(error("ANTISLOP_CLAIMS_INVALID", "claims must be a list"))
        else:
            base = ROOT
            allowed_roots = ("stream/proofs/", "os/evals/video/evidence/", "os/evals/video/golden/", "bridge/out/")
            for i, claim in enumerate(claims):
                raw = claim.get("artifact_id") if isinstance(claim, dict) else None
                if not isinstance(raw, str) or not raw.strip():
                    errors.append(error("ANTISLOP_UNGROUNDED_CLAIM", f"claim[{i}] has no artifact_id pointer"))
                    continue
                pointer = raw.strip()
                rel = None
                if pointer.startswith("artifact://"):
                    rel = pointer[len("artifact://"):].split("#", 1)[0]
                elif not pointer.startswith("/") and ".." not in Path(pointer).parts:
                    rel = pointer
                ok = False
                if rel and any(rel.startswith(r) for r in allowed_roots):
                    target = (base / rel).resolve()
                    try:
                        target.relative_to(base.resolve())
                    except ValueError:
                        ok = False
                    else:
                        ok = target.is_file()
                if not ok:
                    errors.append(error("ANTISLOP_UNGROUNDED_CLAIM", f"claim[{i}] artifact_id {pointer!r} does not resolve to an existing proof artifact"))
                    continue
                expected_sha = claim.get("sha256") if isinstance(claim, dict) else None
                if isinstance(expected_sha, str) and expected_sha:
                    import hashlib as _hashlib
                    actual_sha = _hashlib.sha256((base / rel).read_bytes()).hexdigest()
                    if actual_sha.lower() != expected_sha.lower():
                        errors.append(error("ANTISLOP_UNGROUNDED_CLAIM", f"claim[{i}] sha256 does not match artifact {rel}"))
    return {
        "gate": "G3_ANTI_SLOP_GATE",
        "ok": len(errors) == 0,
        "errors": errors,
        "evidence": {
            "cliches": cliches,
            "unique_trigram_ratio": round(trigram, 4),
            "sentence_count": len(sents),
            "std_dev_words_per_sentence": round(std_dev, 4) if std_dev is not None else None,
            "structural_cosine_max": round(max_cos, 4),
            "prior_outputs_checked": len(priors),
            "claims_checked": len(claims) if isinstance(claims, list) else None,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="G3 anti-slop gate.")
    parser.add_argument("--artifact", required=True, help="JSON with texts[], optional prior_texts[], claims[]")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    try:
        art = json.loads(Path(args.artifact).read_text(encoding="utf-8"))
        res = check_texts(art.get("texts"), prior_texts=art.get("prior_texts"), claims=art.get("claims"))
    except Exception as exc:
        res = {"gate": "G3_ANTI_SLOP_GATE", "ok": False, "errors": [error("ANTISLOP_INPUT_FAILED", str(exc))], "evidence": {}}
    emit(res, args.out)
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

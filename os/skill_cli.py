"""Shared CLI wrapper for blueprint skill verify.py entrypoints."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "os") not in sys.path:
    sys.path.insert(0, str(ROOT / "os"))
if str(ROOT / "os" / "lib") not in sys.path:
    sys.path.insert(0, str(ROOT / "os" / "lib"))

from common import emit, error, result  # noqa: E402
from video_metrics import verify_skill  # noqa: E402


def main(skill_id: str, argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=f"Fail-closed verifier for {skill_id}")
    parser.add_argument("--artifact", required=True, help="JSON artifact to verify")
    parser.add_argument("--out", default=None, help="optional output JSON path")
    parser.add_argument("--registry", default=None, help="PROVENANCE_REGISTRY.jsonl path (clip provenance only)")
    parser.add_argument("--now", default=None, help="ISO timestamp for freshness checks")
    args = parser.parse_args(argv)
    try:
        artifact = json.loads(Path(args.artifact).read_text(encoding="utf-8"))
    except Exception as exc:
        emit(result(skill_id, [error("SKILL_ARTIFACT_READ_FAILED", str(exc))]), args.out)
        return 1
    now = None
    if args.now:
        try:
            raw = args.now[:-1] + "+00:00" if args.now.endswith("Z") else args.now
            now = datetime.fromisoformat(raw).astimezone(timezone.utc)
        except Exception as exc:
            emit(result(skill_id, [error("SKILL_NOW_INVALID", str(exc))]), args.out)
            return 1
    opts = {}
    if args.registry:
        opts["registry_path"] = args.registry
    res = verify_skill(skill_id, artifact, now=now, **opts)
    emit(res, args.out)
    return 0 if res["ok"] else 1

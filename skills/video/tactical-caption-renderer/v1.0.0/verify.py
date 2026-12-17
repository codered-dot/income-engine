#!/usr/bin/env python3
"""Fail-closed verifier entrypoint for video.tactical-caption-renderer."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
for _p in (ROOT, ROOT / "os"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

from skill_cli import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main("video.tactical-caption-renderer"))

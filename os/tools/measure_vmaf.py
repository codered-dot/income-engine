#!/usr/bin/env python3
"""Zero-spend FFmpeg libvmaf proof runner (S6).

Exact command template:
ffmpeg -hide_banner -r {fps} -i "{encoded_output_mp4}" -r {fps} -i "{lossless_reference_mkv}" -an -sn -lavfi "[0:v]setpts=PTS-STARTPTS,format=yuv420p[dist];[1:v]setpts=PTS-STARTPTS,format=yuv420p[ref];[dist][ref]libvmaf=model=version=vmaf_v0.6.1:n_threads=4:log_fmt=json:log_path={vmaf_json_out}" -f null -

The fail-closed measured vmaf value comes only from pooled_metrics.vmaf.mean
in the libvmaf JSON log. Any missing file, libvmaf failure, non-finite value,
or value < 88.0 exits nonzero.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / "os") not in sys.path:
    sys.path.insert(0, str(ROOT / "os"))

from video_metrics import (  # noqa: E402
    VMAF_MIN,
    VMAF_MODEL_VERSION,
    VMAF_REFERENCE,
    build_libvmaf_command,
    build_libvmaf_command_string,
    parse_libvmaf_json,
)


def run_libvmaf(*, encoded: str, reference: str, fps: float, vmaf_json_out: str, ffmpeg: str = "ffmpeg", timeout: int = 600) -> dict[str, Any]:
    cmd = build_libvmaf_command(encoded=encoded, reference=reference, fps=fps, vmaf_json_out=vmaf_json_out, ffmpeg=ffmpeg)
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except FileNotFoundError as exc:
        return {"ok": False, "error": "FFMPEG_OR_LIBVMAF_MISSING", "detail": str(exc), "vmaf": None}
    except Exception as exc:
        return {"ok": False, "error": "LIBVMAF_RUN_FAILED", "detail": str(exc), "vmaf": None}
    if proc.returncode != 0:
        return {"ok": False, "error": "LIBVMAF_RUN_FAILED", "detail": (proc.stderr or proc.stdout)[-500:], "vmaf": None}
    try:
        data = json.loads(Path(vmaf_json_out).read_text(encoding="utf-8"))
    except Exception as exc:
        return {"ok": False, "error": "LIBVMAF_LOG_UNREADABLE", "detail": str(exc), "vmaf": None}
    measured = parse_libvmaf_json(data)
    if measured is None:
        return {"ok": False, "error": "LIBVMAF_VALUE_MISSING", "detail": "pooled_metrics.vmaf.mean missing or non-finite", "vmaf": None}
    if measured < VMAF_MIN:
        return {"ok": False, "error": "KINETIC_VMAF_LOW", "vmaf": measured, "vmaf_min": VMAF_MIN}
    return {
        "ok": True,
        "vmaf": measured,
        "vmaf_min": VMAF_MIN,
        "vmaf_proof": {
            "tool": "ffmpeg_libvmaf",
            "model_version": VMAF_MODEL_VERSION,
            "reference": VMAF_REFERENCE,
            "command": build_libvmaf_command_string(encoded=encoded, reference=reference, fps=fps, vmaf_json_out=vmaf_json_out, ffmpeg=ffmpeg),
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Measure VMAF with FFmpeg libvmaf (vmaf_v0.6.1) against a lossless reference.")
    parser.add_argument("--encoded", required=True, help="encoded output MP4")
    parser.add_argument("--reference", required=True, help="lossless FFV1/yuv420p timeline reference MKV")
    parser.add_argument("--fps", required=True, type=float)
    parser.add_argument("--vmaf-json-out", required=True)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--print-command", action="store_true")
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)
    if args.print_command:
        print(build_libvmaf_command_string(encoded=args.encoded, reference=args.reference, fps=args.fps, vmaf_json_out=args.vmaf_json_out, ffmpeg=args.ffmpeg))
        return 0
    res = run_libvmaf(encoded=args.encoded, reference=args.reference, fps=args.fps, vmaf_json_out=args.vmaf_json_out, ffmpeg=args.ffmpeg)
    text = json.dumps(res, indent=2, sort_keys=True) + "\n"
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(text, encoding="utf-8")
    print(text, end="")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())

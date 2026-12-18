import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np


def _load_cascades():
    base = Path(cv2.data.haarcascades)
    front = cv2.CascadeClassifier(str(base / "haarcascade_frontalface_default.xml"))
    prof = cv2.CascadeClassifier(str(base / "haarcascade_profileface.xml"))
    if front.empty():
        raise RuntimeError("ERR_OPENCV_HAAR_CASCADE_MISSING")
    return front, prof


def _probe_duration(video_path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(video_path)],
        text=True,
    )
    return float(json.loads(out).get("format", {}).get("duration") or 0.0)


def _sample_frames(video_path: Path, ratios=(0.12, 0.30, 0.50, 0.70, 0.88)) -> list[np.ndarray]:
    dur = _probe_duration(video_path)
    if dur <= 0.4:
        return []
    frames = []
    with tempfile.TemporaryDirectory(prefix="codered_vis_") as td:
        for i, r in enumerate(ratios):
            t = max(0.2, min(dur - 0.2, dur * r))
            jpg = Path(td) / f"f_{i}.jpg"
            proc = subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video_path), "-frames:v", "1", "-q:v", "2", str(jpg)],
                capture_output=True,
            )
            if proc.returncode == 0 and jpg.exists():
                img = cv2.imread(str(jpg))
                if img is not None:
                    frames.append(img)
    return frames


def analyze_frame_metrics(img: np.ndarray, front_cas, prof_cas) -> dict:
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    mean_luma = float(np.mean(gray))

    # Dominant uniform-color / rating-card / black-void ratio
    quant = (gray // 8).astype(np.uint8)
    hist = np.bincount(quant.ravel(), minlength=32)
    dominant_ratio = float(np.max(hist) / max(1, gray.size))

    # Edge density (Laplacian / Sobel)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.sqrt(gx * gx + gy * gy)
    edge_mean = float(np.mean(mag))

    # Face detection (frontal + profile) on downscaled frame for speed & sensitivity
    scale = 640.0 / max(1, w)
    small_gray = cv2.resize(gray, (max(64, int(w * scale)), max(64, int(h * scale))))
    faces_f = front_cas.detectMultiScale(small_gray, scaleFactor=1.12, minNeighbors=5, minSize=(36, 36))
    faces_p = prof_cas.detectMultiScale(small_gray, scaleFactor=1.12, minNeighbors=5, minSize=(36, 36)) if not prof_cas.empty() else ()
    all_faces = list(faces_f) + list(faces_p)
    small_area = float(small_gray.shape[0] * small_gray.shape[1])
    max_face_ratio = max([float(fw * fh) / small_area for (_, _, fw, fh) in all_faces], default=0.0)

    return {
        "mean_luma": round(mean_luma, 2),
        "dominant_color_ratio": round(dominant_ratio, 4),
        "edge_mean": round(edge_mean, 2),
        "face_count": len(all_faces),
        "max_face_area_ratio": round(max_face_ratio, 4),
    }


def audit_clip_visual(video_path: Path) -> dict:
    if not video_path.exists():
        raise FileNotFoundError(f"ERR_CLIP_NOT_FOUND: {video_path}")
    front_cas, prof_cas = _load_cascades()
    frames = _sample_frames(video_path)
    if len(frames) < 3:
        return {"ok": False, "reasons": ["ERR_TOO_FEW_SAMPLED_FRAMES"]}

    per_frame = [analyze_frame_metrics(f, front_cas, prof_cas) for f in frames]
    grays = [cv2.cvtColor(cv2.resize(f, (320, 180)), cv2.COLOR_BGR2GRAY).astype(np.float32) for f in frames]
    diffs = [float(np.mean(np.abs(grays[i + 1] - grays[i]))) for i in range(len(grays) - 1)]
    mean_temporal_diff = float(np.mean(diffs)) if diffs else 0.0

    # Check static corner watermark / lower-third TV ticker persistence across frames
    corner_slices = [
        (0.0, 0.20, 0.0, 0.14),   # TL
        (0.80, 1.0, 0.0, 0.14),   # TR (catches AFN Stuttgart)
        (0.0, 0.25, 0.84, 1.0),   # BL
        (0.75, 1.0, 0.84, 1.0),   # BR
        (0.15, 0.85, 0.78, 0.94), # Lower-third ticker (catches www.tinelli.eu)
    ]
    static_overlay_hits = 0
    for x0, x1, y0, y1 in corner_slices:
        patches = [g[int(180 * y0):int(180 * y1), int(320 * x0):int(320 * x1)] for g in grays]
        patch_diff = float(np.mean([np.mean(np.abs(patches[i + 1] - patches[i])) for i in range(len(patches) - 1)]))
        patch_edge = float(np.mean(np.abs(cv2.Laplacian(patches[len(patches) // 2], cv2.CV_32F))))
        if patch_diff < 2.2 and patch_edge > 14.0:
            static_overlay_hits += 1

    face_frames = sum(1 for m in per_frame if m["face_count"] > 0)
    max_face = max(m["max_face_area_ratio"] for m in per_frame)
    mean_luma = float(np.mean([m["mean_luma"] for m in per_frame]))
    max_dom = max(m["dominant_color_ratio"] for m in per_frame)
    dark_frames = sum(1 for m in per_frame if m["mean_luma"] < 28.0)

    reasons = []
    if face_frames >= 2 or max_face > 0.025:
        reasons.append(f"TALKING_HEAD_OR_FACE_DETECTED (frames={face_frames}/5 max_area={max_face})")
    if mean_temporal_diff < 2.8:
        reasons.append(f"STATIC_SLIDE_OR_TEXT_CARD (temporal_diff={mean_temporal_diff:.2f} < 2.8)")
    if max_dom > 0.58:
        reasons.append(f"UNIFORM_RATING_OR_SOLID_CARD (dominant_ratio={max_dom:.3f} > 0.58)")
    if mean_luma < 28.0 or mean_luma > 235.0 or dark_frames >= 2:
        reasons.append(f"DARK_OR_BLOWN_FRAME (mean_luma={mean_luma:.1f} dark_frames={dark_frames})")
    if static_overlay_hits >= 1 and mean_temporal_diff >= 2.8:
        # Static watermark/lower-third over moving video
        reasons.append(f"STATIC_CORNER_LOGO_OR_LOWER_THIRD (hits={static_overlay_hits})")

    return {
        "ok": len(reasons) == 0,
        "reasons": reasons,
        "mean_temporal_diff": round(mean_temporal_diff, 3),
        "max_dominant_color_ratio": round(max_dom, 4),
        "mean_luma": round(mean_luma, 2),
        "face_frames": face_frames,
        "max_face_area_ratio": round(max_face, 4),
        "static_overlay_hits": static_overlay_hits,
    }


def pick_best_thumbnail_timestamp(video_path: Path) -> dict:
    dur = _probe_duration(video_path)
    front_cas, prof_cas = _load_cascades()
    candidates = [t for t in (4.5, 9.0, 15.0, 22.0, 30.0, max(2.0, dur * 0.45), max(3.0, dur * 0.7)) if 1.0 <= t <= max(1.5, dur - 1.5)]
    best = None
    with tempfile.TemporaryDirectory(prefix="codered_th_") as td:
        for i, t in enumerate(candidates):
            jpg = Path(td) / f"th_{i}.jpg"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video_path), "-frames:v", "1", "-q:v", "2", str(jpg)], check=True)
            img = cv2.imread(str(jpg))
            if img is None:
                continue
            m = analyze_frame_metrics(img, front_cas, prof_cas)
            if m["face_count"] > 0 or m["max_face_area_ratio"] > 0.015:
                continue
            if m["dominant_color_ratio"] > 0.50 or m["mean_luma"] < 48.0 or m["mean_luma"] > 205.0:
                continue
            # Prefer high visual texture/action detail + rich mid-tone luma
            score = m["edge_mean"] - (abs(m["mean_luma"] - 115.0) * 0.15) - (m["dominant_color_ratio"] * 40.0)
            if best is None or score > best["score"]:
                best = {"timestamp_s": round(t, 2), "score": round(score, 2), **m}
    if best is None:
        return {"ok": False, "timestamp_s": 5.0, "reason": "NO_FACE_FREE_NON_SLIDE_THUMB_FRAME"}
    return {"ok": True, **best}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--clip", help="Audit a video clip for talking heads, slides, rating cards, watermarks")
    ap.add_argument("--best-thumb", dest="best_thumb", help="Find best non-face, non-slide timestamp for thumbnail")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    if args.best_thumb:
        res = pick_best_thumbnail_timestamp(Path(args.best_thumb))
        print(json.dumps(res, indent=2))
        return 0 if res.get("ok") else 1
    if args.clip:
        res = audit_clip_visual(Path(args.clip))
        print(json.dumps(res, indent=2))
        return 0 if res["ok"] else 1
    ap.error("Provide --clip or --best-thumb")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())

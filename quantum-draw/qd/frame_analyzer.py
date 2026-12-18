from __future__ import annotations

import json
import subprocess
import tempfile
import wave
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.signal import butter, filtfilt, find_peaks

from qd.ball_ocr import BallDigitRecognizer


@dataclass
class TrackState:
    track_id: int
    x: float
    y: float
    vx: float
    vy: float
    radius: float
    is_red: bool
    age: int = 1
    missed: int = 0
    in_chamber: bool = True


def extract_audio_envelope(video_path: Path, sample_rate: int = 16000, highpass_hz: float = 1200.0) -> dict[str, Any]:
    """Extracts high-pass acoustic collision/click energy envelope using FFmpeg + SciPy."""
    with tempfile.TemporaryDirectory() as tmpd:
        wav_path = Path(tmpd) / "audio.wav"
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(video_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-f",
            "wav",
            str(wav_path),
        ]
        proc = subprocess.run(cmd, capture_output=True)
        if proc.returncode != 0 or not wav_path.exists() or wav_path.stat().st_size < 128:
            return {"audio_available": False, "envelope_hz": 100.0, "envelope": [], "click_rate_hz": 0.0, "peak_times_sec": []}

        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.readframes(wf.getnframes())
            sr = wf.getframerate()
        samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
        if samples.size < sr // 2:
            return {"audio_available": False, "envelope_hz": 100.0, "envelope": [], "click_rate_hz": 0.0, "peak_times_sec": []}

        nyq = 0.5 * sr
        cutoff = min(highpass_hz / nyq, 0.9)
        b, a = butter(4, cutoff, btype="high")
        hp = filtfilt(b, a, samples)

        # Bin at 100 Hz (10ms energy bins)
        env_hz = 100.0
        hop = max(1, int(sr / env_hz))
        n_bins = len(hp) // hop
        binned = np.mean(hp[: n_bins * hop].reshape(n_bins, hop) ** 2, axis=1)
        binned = binned / (np.max(binned) + 1e-9)

        peaks, _ = find_peaks(binned, height=0.12, distance=int(0.04 * env_hz), prominence=0.05)
        peak_times = [round(float(p / env_hz), 3) for p in peaks]
        dur_sec = max(len(samples) / sr, 1e-3)
        return {
            "audio_available": True,
            "envelope_hz": env_hz,
            "envelope": np.round(binned, 5).tolist(),
            "click_rate_hz": round(len(peaks) / dur_sec, 3),
            "peak_times_sec": peak_times,
        }


def detect_balls_in_frame(
    frame_bgr: np.ndarray,
    min_r: int = 12,
    max_r: int = 95,
) -> list[dict[str, Any]]:
    """Detects white and red lottery balls via LAB color segmentation + watershed/circle geometry."""
    lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, _ = cv2.split(lab)
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    s_ch = hsv[:, :, 1]

    # White ball candidate mask: high luminance, low saturation
    white_mask = ((l_ch > 158) & (s_ch < 75)).astype(np.uint8) * 255
    # Red Powerball candidate mask: high LAB a* channel and saturated
    red_mask = ((a_ch > 148) & (s_ch > 75) & (l_ch > 50)).astype(np.uint8) * 255

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    detections: list[dict[str, Any]] = []
    for mask, is_red in ((white_mask, False), (red_mask, True)):
        cleaned = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
        cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel)
        contours, _ = cv2.findContours(cleaned, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < np.pi * (min_r ** 2) * 0.65:
                continue
            perim = cv2.arcLength(cnt, True)
            if perim <= 1e-3:
                continue
            circularity = 4.0 * np.pi * area / (perim * perim)
            (cx, cy), rad = cv2.minEnclosingCircle(cnt)
            if not (min_r <= rad <= max_r):
                continue
            if circularity < 0.45:
                continue
            detections.append({
                "x": float(cx),
                "y": float(cy),
                "r": float(rad),
                "is_red": is_red,
                "circularity": float(circularity),
            })
    return detections


def _estimate_chamber_roi(motion_accum: np.ndarray, frame_w: int, frame_h: int) -> tuple[float, float, float]:
    norm = cv2.GaussianBlur(motion_accum, (21, 21), 0)
    thresh = float(np.percentile(norm, 85))
    mask = (norm >= max(thresh, 1e-3)).astype(np.uint8) * 255
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return frame_w * 0.5, frame_h * 0.5, min(frame_w, frame_h) * 0.35
    largest = max(contours, key=cv2.contourArea)
    (cx, cy), rad = cv2.minEnclosingCircle(largest)
    return float(cx), float(cy), max(float(rad), min(frame_w, frame_h) * 0.2)


def analyze_draw_video(
    video_path: str | Path,
    cfg: dict[str, Any],
    official_whites: list[int] | None = None,
    official_drawn_order: list[int] | None = None,
    official_red: int | None = None,
    recognizer: BallDigitRecognizer | None = None,
) -> dict[str, Any]:
    vpath = Path(video_path)
    cv_cfg = cfg["cv"]
    recognizer = recognizer or BallDigitRecognizer()

    audio_info = extract_audio_envelope(
        vpath,
        sample_rate=int(cv_cfg["audio_sample_rate"]),
        highpass_hz=float(cv_cfg["audio_highpass_hz"]),
    )

    cap = cv2.VideoCapture(str(vpath))
    if not cap.isOpened():
        raise IOError(f"Unable to open video: {vpath}")

    native_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    frame_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920)
    frame_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1080)
    duration_sec = total_frames / max(native_fps, 1.0)

    # Pass 1: Sparse scan for motion chamber ROI, mixing agitation speeds, and exit candidate events
    pass1_fps = float(cv_cfg["pass1_fps"])
    stride = max(1, int(round(native_fps / pass1_fps)))
    scale = min(1.0, 640.0 / max(frame_w, 1))
    sw, sh = max(64, int(frame_w * scale)), max(64, int(frame_h * scale))

    motion_accum = np.zeros((sh, sw), dtype=np.float32)
    prev_gray: np.ndarray | None = None
    sparse_records: list[dict[str, Any]] = []

    frame_idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if frame_idx % stride == 0:
            small = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(np.float32)
            if prev_gray is not None:
                motion_accum += np.abs(gray - prev_gray)
            prev_gray = gray
            dets = detect_balls_in_frame(
                small,
                min_r=max(6, int(cv_cfg["min_ball_radius_px"] * scale)),
                max_r=max(12, int(cv_cfg["max_ball_radius_px"] * scale)),
            )
            sparse_records.append({
                "frame_idx": frame_idx,
                "t": frame_idx / native_fps,
                "dets": dets,
            })
        frame_idx += 1

    cx_s, cy_s, rad_s = _estimate_chamber_roi(motion_accum, sw, sh)
    cx, cy, ch_rad = cx_s / scale, cy_s / scale, rad_s / scale

    # Multi-object Hungarian tracker over sparse detections
    tracks: dict[int, TrackState] = {}
    next_tid = 1
    speeds: list[float] = []
    exit_candidates: list[dict[str, Any]] = []
    max_link = float(cv_cfg["max_track_link_px"]) * scale

    for srec in sparse_records:
        t_sec = srec["t"]
        dets = srec["dets"]
        active_ids = list(tracks.keys())
        matched_det_indices: set[int] = set()
        matched_track_ids: set[int] = set()

        if active_ids and dets:
            cost = np.full((len(active_ids), len(dets)), 1e6, dtype=np.float64)
            for r_i, tid in enumerate(active_ids):
                tr = tracks[tid]
                px = tr.x + tr.vx
                py = tr.y + tr.vy
                for c_i, d in enumerate(dets):
                    if tr.is_red != d["is_red"]:
                        continue
                    dist = float(np.hypot(d["x"] - px, d["y"] - py))
                    if dist <= max_link:
                        cost[r_i, c_i] = dist
            rows, cols = linear_sum_assignment(cost)
            for r_i, c_i in zip(rows, cols):
                if cost[r_i, c_i] < max_link:
                    tid = active_ids[r_i]
                    d = dets[c_i]
                    tr = tracks[tid]
                    vx = d["x"] - tr.x
                    vy = d["y"] - tr.y
                    tr.vx, tr.vy = vx, vy
                    tr.x, tr.y, tr.radius = d["x"], d["y"], d["r"]
                    tr.age += 1
                    tr.missed = 0
                    matched_det_indices.add(c_i)
                    matched_track_ids.add(tid)

                    spd_px_s = float(np.hypot(vx, vy) * pass1_fps / scale)
                    dist_center = float(np.hypot(tr.x - cx_s, tr.y - cy_s))
                    currently_in_chamber = dist_center <= rad_s * 1.05
                    if currently_in_chamber:
                        speeds.append(spd_px_s)
                    elif tr.in_chamber and not currently_in_chamber and tr.age >= 2:
                        exit_candidates.append({
                            "track_id": tid,
                            "t_sec": t_sec,
                            "is_red": tr.is_red,
                            "x_full": tr.x / scale,
                            "y_full": tr.y / scale,
                            "r_full": tr.radius / scale,
                        })
                    tr.in_chamber = currently_in_chamber

        for tid in active_ids:
            if tid not in matched_track_ids:
                tracks[tid].missed += 1
                if tracks[tid].missed > 4:
                    del tracks[tid]

        for c_i, d in enumerate(dets):
            if c_i not in matched_det_indices:
                in_ch = float(np.hypot(d["x"] - cx_s, d["y"] - cy_s)) <= rad_s * 1.05
                # A slow/stationary ball appearing outside the turbulent chamber can also be an exit display slot
                tracks[next_tid] = TrackState(
                    track_id=next_tid,
                    x=d["x"],
                    y=d["y"],
                    vx=0.0,
                    vy=0.0,
                    radius=d["r"],
                    is_red=d["is_red"],
                    in_chamber=in_ch,
                )
                if not in_ch:
                    exit_candidates.append({
                        "track_id": next_tid,
                        "t_sec": t_sec,
                        "is_red": d["is_red"],
                        "x_full": d["x"] / scale,
                        "y_full": d["y"] / scale,
                        "r_full": d["r"] / scale,
                    })
                next_tid += 1

    # Deduplicate exit windows close in time (<1.2s apart) per color
    dedup_exits: list[dict[str, Any]] = []
    for cand in sorted(exit_candidates, key=lambda c: c["t_sec"]):
        if any(
            abs(cand["t_sec"] - prev["t_sec"]) < 1.2 and cand["is_red"] == prev["is_red"]
            and np.hypot(cand["x_full"] - prev["x_full"], cand["y_full"] - prev["y_full"]) < 120.0
            for prev in dedup_exits
        ):
            continue
        dedup_exits.append(cand)

    # Pass 2: Astra-style high-FPS rewind around candidate exit events
    pre_sec = float(cv_cfg["rewind_pre_sec"])
    post_sec = float(cv_cfg["rewind_post_sec"])
    pass2_fps = float(cv_cfg["pass2_fps"])
    step2 = max(1, int(round(native_fps / min(pass2_fps, native_fps))))

    exit_events: list[dict[str, Any]] = []
    prev_exit_t = None
    all_radii = [d["r"] / scale for s in sparse_records for d in s["dets"]]
    med_radius = float(np.median(all_radii)) if all_radii else 24.0

    for cand in dedup_exits[:15]:
        t0 = max(0.0, cand["t_sec"] - 0.3)
        t1 = min(duration_sec, cand["t_sec"] + post_sec)
        f0 = int(t0 * native_fps)
        f1 = int(t1 * native_fps)
        cap.set(cv2.CAP_PROP_POS_FRAMES, f0)

        crops: list[np.ndarray] = []
        tx, ty, tr_px = cand["x_full"], cand["y_full"], max(cand["r_full"], 14.0)
        for f_i in range(f0, f1 + 1):
            ret, frame = cap.read()
            if not ret:
                break
            if (f_i - f0) % step2 != 0:
                continue
            pad = int(tr_px * 1.25)
            x1 = max(0, int(tx - pad))
            y1 = max(0, int(ty - pad))
            x2 = min(frame_w, int(tx + pad))
            y2 = min(frame_h, int(ty + pad))
            roi = frame[y1:y2, x1:x2]
            if roi.size == 0:
                continue
            # Refine center locally if a ball is still inside ROI
            local_dets = detect_balls_in_frame(roi, min_r=max(8, int(tr_px * 0.5)), max_r=int(tr_px * 1.6))
            same_col = [d for d in local_dets if d["is_red"] == cand["is_red"]]
            if same_col:
                best_d = min(same_col, key=lambda d: np.hypot((x1 + d["x"]) - tx, (y1 + d["y"]) - ty))
                tx = x1 + best_d["x"]
                ty = y1 + best_d["y"]
                tr_px = best_d["r"]
                cr_r = int(tr_px * 1.08)
                cx1, cy1 = max(0, int(tx - cr_r)), max(0, int(ty - cr_r))
                cx2, cy2 = min(frame_w, int(tx + cr_r)), min(frame_h, int(ty + cr_r))
                patch = frame[cy1:cy2, cx1:cx2]
                if patch.size > 0:
                    crops.append(patch)
            else:
                crops.append(roi)

        ocr_res = recognizer.predict_sequence(
            crops,
            is_red_ball=cand["is_red"],
            top_k=int(cv_cfg["ocr_top_k"]),
        )
        z_est = float((med_radius - tr_px) / max(med_radius, 1.0))
        pos_3d = [
            round((tx - cx) / max(ch_rad, 1.0), 4),
            round((cy - ty) / max(ch_rad, 1.0), 4),
            round(z_est, 4),
        ]
        interval = round(cand["t_sec"] - prev_exit_t, 3) if prev_exit_t is not None else None
        prev_exit_t = cand["t_sec"]
        exit_events.append({
            "ball_type": "red" if cand["is_red"] else "white",
            "predicted_num": ocr_res["predicted_num"],
            "confidence": round(ocr_res["confidence"], 4),
            "top_k": ocr_res["top_k"],
            "probs": ocr_res["probs"],
            "exit_timestamp_sec": round(cand["t_sec"], 3),
            "interval_from_prev_sec": interval,
            "pos_3d_pre_exit": pos_3d,
            "frames_used": ocr_res["frames_used"],
        })

    cap.release()

    # Enforce without-replacement uniqueness on top-5 white exit candidates via Hungarian assignment
    white_events = [e for e in exit_events if e["ball_type"] == "white"]
    red_events = [e for e in exit_events if e["ball_type"] == "red"]

    selected_whites = sorted(white_events, key=lambda e: (-e["confidence"], e["exit_timestamp_sec"]))[:5]
    selected_whites = sorted(selected_whites, key=lambda e: e["exit_timestamp_sec"])
    detected_whites_order: list[int] = []
    if selected_whites:
        cost_mat = np.zeros((len(selected_whites), 69), dtype=np.float64)
        for idx, ev in enumerate(selected_whites):
            probs = np.clip(np.asarray(ev["probs"], dtype=np.float64), 1e-6, 1.0)
            cost_mat[idx, :] = -np.log(probs)
        rows, cols = linear_sum_assignment(cost_mat)
        for r, c in sorted(zip(rows, cols), key=lambda x: x[0]):
            num = int(c + 1)
            selected_whites[r]["assigned_unique_num"] = num
            detected_whites_order.append(num)

    detected_red = None
    if red_events:
        best_red = max(red_events, key=lambda e: e["confidence"])
        detected_red = int(best_red["predicted_num"])

    mean_spd = float(np.mean(speeds)) if speeds else 0.0
    p90_spd = float(np.percentile(speeds, 90)) if speeds else 0.0
    # Normalized kinetic energy / agitation indicator relative to chamber diameter
    agitation_proxy = round(mean_spd / max(2.0 * ch_rad, 1.0), 4)

    cross_check: dict[str, Any] = {}
    if official_whites is not None:
        set_hits = len(set(detected_whites_order) & set(official_whites))
        cross_check["official_whites_sorted"] = official_whites
        cross_check["official_set_match_count"] = set_hits
        cross_check["exact_set_match"] = set(detected_whites_order) == set(official_whites)
    if official_drawn_order is not None:
        order_hits = sum(
            1 for a, b in zip(detected_whites_order, official_drawn_order) if a == b
        )
        cross_check["official_drawn_order"] = official_drawn_order
        cross_check["official_order_match_count"] = order_hits
    if official_red is not None:
        cross_check["official_red"] = official_red
        cross_check["official_red_match"] = detected_red == official_red

    return {
        "video_path": str(vpath),
        "duration_sec": round(duration_sec, 3),
        "native_fps": round(native_fps, 3),
        "chamber_bbox": {
            "cx_px": round(cx, 2),
            "cy_px": round(cy, 2),
            "radius_px": round(ch_rad, 2),
        },
        "agitation_speed_mean_px_s": round(mean_spd, 2),
        "agitation_speed_p90_px_s": round(p90_spd, 2),
        "air_or_paddle_energy_proxy": agitation_proxy,
        "audio_click_rate_hz": audio_info["click_rate_hz"],
        "audio_peak_times_sec": audio_info["peak_times_sec"][:200],
        "detected_whites_order": detected_whites_order,
        "detected_red": detected_red,
        "exit_events": [
            {k: v for k, v in ev.items() if k != "probs"}
            for ev in exit_events
        ],
        "cross_check": cross_check,
    }


def analyze_video_batch(
    video_paths: list[Path],
    out_jsonl: str | Path,
    cfg: dict[str, Any],
    draw_lookup: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    recognizer = BallDigitRecognizer()
    out_path = Path(out_jsonl)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    with out_path.open("w", encoding="utf-8") as fh:
        for vp in video_paths:
            # Attempt to resolve draw date from filename YYYY-MM-DD
            date_key = None
            for token in vp.stem.split("_"):
                if len(token) == 10 and token[4] == "-" and token[7] == "-":
                    date_key = token
                    break
            meta = (draw_lookup or {}).get(date_key or "", {})
            rec = analyze_draw_video(
                vp,
                cfg=cfg,
                official_whites=meta.get("whites_sorted"),
                official_drawn_order=meta.get("whites_drawn_order"),
                official_red=meta.get("red_ball"),
                recognizer=recognizer,
            )
            if date_key:
                rec["draw_date"] = date_key
            results.append(rec)
            fh.write(json.dumps(rec) + "\n")
    return results

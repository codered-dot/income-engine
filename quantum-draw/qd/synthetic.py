from __future__ import annotations

import math
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import cv2
import numpy as np


def generate_synthetic_draw_video(
    out_mp4: str | Path,
    target_whites: list[int] | None = None,
    target_red: int = 9,
    duration_sec: float = 12.0,
    fps: int = 30,
    width: int = 640,
    height: int = 480,
    seed: int = 42,
) -> dict[str, Any]:
    """
    Synthesizes a deterministic mechanical ball-draw clip with rotating balls inside a mixing chamber,
    scheduled chute exits with bold printed digits, and synchronized audio collision click transients.
    Used for offline CI verification and Astra-style audio-visual physics testing.
    """
    rng = np.random.default_rng(seed)
    target_whites = target_whites or [52, 40, 48, 18, 30]
    out_path = Path(out_mp4)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    n_frames = int(round(duration_sec * fps))
    cx, cy = int(width * 0.44), int(height * 0.52)
    ch_r = int(min(width, height) * 0.35)
    ball_r = max(16, int(min(width, height) * 0.045))

    # 18 ambient white chamber balls + 5 scheduled white exit balls + 1 red PB
    n_amb = 18
    amb_pos = rng.uniform(-ch_r * 0.55, ch_r * 0.55, size=(n_amb, 2)).astype(np.float64)
    amb_vel = rng.normal(0.0, 140.0, size=(n_amb, 2)).astype(np.float64)
    amb_nums = rng.choice(np.arange(1, 70), size=n_amb, replace=False).tolist()

    # Exit timeline: 5 whites at t=2.0, 3.6, 5.2, 6.8, 8.4s; red at t=10.0s
    exit_schedule = [
        {"num": num, "is_red": False, "t_exit": 2.0 + i * 1.6, "slot_y": int(height * (0.18 + i * 0.14))}
        for i, num in enumerate(target_whites)
    ]
    exit_schedule.append({"num": target_red, "is_red": True, "t_exit": 10.0, "slot_y": int(height * 0.88)})

    audio_sr = 16000
    audio = rng.normal(0.0, 0.008, size=int(duration_sec * audio_sr)).astype(np.float32)

    with tempfile.TemporaryDirectory() as tmpd:
        tmp = Path(tmpd)
        raw_avi = tmp / "silent.avi"
        wav_file = tmp / "synth.wav"
        writer = cv2.VideoWriter(str(raw_avi), cv2.VideoWriter_fourcc(*"MJPG"), float(fps), (width, height))

        dt = 1.0 / fps
        click_times: list[float] = []

        for f_idx in range(n_frames):
            t = f_idx * dt
            frame = np.full((height, width, 3), (28, 30, 38), dtype=np.uint8)
            cv2.circle(frame, (cx, cy), ch_r, (70, 75, 92), 3)
            cv2.rectangle(frame, (int(width * 0.80), int(height * 0.08)), (int(width * 0.96), int(height * 0.94)), (50, 54, 68), 2)

            # Update ambient mixing balls
            for i in range(n_amb):
                amb_pos[i] += amb_vel[i] * dt
                r_dist = float(np.hypot(amb_pos[i, 0], amb_pos[i, 1]))
                if r_dist > ch_r - ball_r:
                    nx, ny = amb_pos[i, 0] / r_dist, amb_pos[i, 1] / r_dist
                    amb_pos[i, 0] = nx * (ch_r - ball_r)
                    amb_pos[i, 1] = ny * (ch_r - ball_r)
                    vn = amb_vel[i, 0] * nx + amb_vel[i, 1] * ny
                    if vn > 0:
                        amb_vel[i, 0] -= 1.85 * vn * nx
                        amb_vel[i, 1] -= 1.85 * vn * ny
                        click_times.append(t)
                bx, by = int(cx + amb_pos[i, 0]), int(cy + amb_pos[i, 1])
                cv2.circle(frame, (bx, by), ball_r, (238, 238, 240), -1)
                cv2.circle(frame, (bx, by), ball_r, (180, 180, 188), 1)
                _draw_ball_label(frame, bx, by, ball_r, amb_nums[i], is_red=False)

            # Draw exiting / exited balls moving cleanly from chamber boundary to right chute rail
            for ev in exit_schedule:
                dt_ev = t - ev["t_exit"]
                if -0.2 <= dt_ev <= 1.5:
                    alpha = np.clip((dt_ev + 0.2) / 0.6, 0.0, 1.0)
                    bx = int((cx + ch_r * 0.88) * (1.0 - alpha) + int(width * 0.88) * alpha)
                    by = int(cy * (1.0 - alpha) + ev["slot_y"] * alpha)
                    color = (45, 45, 225) if ev["is_red"] else (245, 245, 248)
                    cv2.circle(frame, (bx, by), ball_r, color, -1)
                    _draw_ball_label(frame, bx, by, ball_r, ev["num"], is_red=ev["is_red"])
                    if abs(dt_ev) < 0.5 * dt:
                        click_times.append(t)

            writer.write(frame)
        writer.release()

        # Render synthetic high-frequency click impulses into audio track
        for ct in click_times:
            idx0 = int(ct * audio_sr)
            pulse_len = int(0.025 * audio_sr)
            if idx0 + pulse_len < len(audio):
                t_p = np.arange(pulse_len, dtype=np.float32) / audio_sr
                pulse = 0.55 * np.exp(-t_p / 0.005) * np.sin(2.0 * np.pi * 2400.0 * t_p)
                audio[idx0 : idx0 + pulse_len] += pulse

        pcm = np.clip(audio * 32767.0, -32767, 32767).astype(np.int16)
        with wave.open(str(wav_file), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(audio_sr)
            wf.writeframes(pcm.tobytes())

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(raw_avi),
                "-i",
                str(wav_file),
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-shortest",
                str(out_path),
            ],
            check=True,
            capture_output=True,
        )

    return {
        "video_path": str(out_path),
        "target_whites_order": target_whites,
        "target_red": target_red,
        "duration_sec": duration_sec,
        "fps": fps,
        "exit_schedule": exit_schedule,
    }


def _draw_ball_label(frame: np.ndarray, bx: int, by: int, r: int, num: int, is_red: bool) -> None:
    text = str(num)
    font = cv2.FONT_HERSHEY_DUPLEX
    scale = max(0.45, r / 30.0)
    thickness = 2
    (tw, th), _ = cv2.getTextSize(text, font, scale, thickness)
    color = (255, 255, 255) if is_red else (20, 20, 25)
    cv2.putText(frame, text, (bx - tw // 2, by + th // 2), font, scale, color, thickness, cv2.LINE_AA)

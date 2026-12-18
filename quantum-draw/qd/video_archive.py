from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any


def sha256_file(path: str | Path, chunk_size: int = 4 * 1024 * 1024) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        while True:
            chunk = fh.read(chunk_size)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def probe_media(path: str | Path) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    proc = subprocess.run(cmd, check=True, capture_output=True, text=True)
    info = json.loads(proc.stdout)
    streams = info.get("streams", [])
    vstreams = [s for s in streams if s.get("codec_type") == "video"]
    astreams = [s for s in streams if s.get("codec_type") == "audio"]
    if not vstreams:
        raise ValueError(f"No video stream in {path}")
    vs = vstreams[0]
    fps_raw = vs.get("avg_frame_rate") or vs.get("r_frame_rate") or "30/1"
    num, den = fps_raw.split("/") if "/" in fps_raw else (fps_raw, "1")
    fps = float(num) / max(float(den), 1.0)
    dur = float(info.get("format", {}).get("duration") or vs.get("duration") or 0.0)
    return {
        "width": int(vs["width"]),
        "height": int(vs["height"]),
        "fps": round(fps, 3),
        "duration_sec": dur,
        "has_audio": len(astreams) > 0,
        "vcodec": vs.get("codec_name"),
    }


def download_video_ytdlp(
    url: str,
    out_stem: Path,
    cfg: dict[str, Any],
    cookies_path: Path | None = None,
) -> Path:
    arch = cfg["archive"]
    fmt = (
        f"bv*[height>={arch['min_height']}]+ba/"
        f"b[height>={arch['min_height']}]/"
        "bv*+ba/b"
    )
    out_tmpl = str(out_stem) + ".%(ext)s"
    cmd = [
        "yt-dlp",
        "--no-playlist",
        "-f",
        fmt,
        "--merge-output-format",
        "mp4",
        "--retries",
        "5",
        "--fragment-retries",
        "5",
        "--sleep-interval",
        str(arch["ytdlp_sleep_sec"]),
        "--max-sleep-interval",
        str(arch["ytdlp_max_sleep_sec"]),
        "-o",
        out_tmpl,
    ]
    if cookies_path and cookies_path.exists():
        cmd.extend(["--cookies", str(cookies_path)])
    cmd.append(url)
    subprocess.run(cmd, check=True)
    candidates = sorted(out_stem.parent.glob(f"{out_stem.name}.*"))
    mp4s = [c for c in candidates if c.suffix.lower() == ".mp4"]
    if mp4s:
        return mp4s[0]
    if candidates:
        return candidates[0]
    raise FileNotFoundError(f"yt-dlp produced no output for {url}")


def normalize_clip_ffmpeg(
    src_path: Path,
    dst_path: Path,
    cfg: dict[str, Any],
    has_audio: bool,
) -> dict[str, Any]:
    arch = cfg["archive"]
    w = int(arch["target_width"])
    h = int(arch["target_height"])
    fps = int(arch["target_fps"])
    vf = (
        f"scale={w}:{h}:force_original_aspect_ratio=decrease,"
        f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,fps={fps},format=yuv420p"
    )
    cmd = ["ffmpeg", "-y", "-i", str(src_path)]
    if not has_audio:
        cmd.extend(["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", "-shortest"])
    cmd.extend([
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        str(arch["video_preset"]),
        "-crf",
        str(arch["video_crf"]),
        "-g",
        str(fps),
        "-keyint_min",
        str(fps),
        "-sc_threshold",
        "0",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-b:a",
        str(arch["audio_bitrate"]),
        "-af",
        "aresample=async=1:first_pts=0",
        "-movflags",
        "+faststart",
        str(dst_path),
    ])
    subprocess.run(cmd, check=True, capture_output=True)
    return probe_media(dst_path)


def validate_raw_clip(meta: dict[str, Any], cfg: dict[str, Any], allow_archival_fallback: bool) -> tuple[bool, str]:
    arch = cfg["archive"]
    min_h = int(arch["min_height"])
    min_d = float(arch["min_duration_sec"])
    max_d = float(arch["max_duration_sec"])
    if not (min_d <= meta["duration_sec"] <= max_d):
        return False, f"duration {meta['duration_sec']:.2f}s outside [{min_d}, {max_d}]"
    if meta["height"] < min_h and not allow_archival_fallback:
        return False, f"height {meta['height']} < {min_h} (strict_1080p)"
    return True, "ok"


def _concat_mp4_list(clips: list[Path], out_mp4: Path) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as tf:
        for c in clips:
            escaped = str(c.resolve()).replace("'", "'\\''")
            tf.write(f"file '{escaped}'\n")
        list_path = Path(tf.name)
    try:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_path),
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(out_mp4),
            ],
            check=True,
            capture_output=True,
        )
    finally:
        list_path.unlink(missing_ok=True)


def build_sharded_archive(
    catalog_entries: list[dict[str, Any]],
    out_dir: str | Path,
    cfg: dict[str, Any],
    allow_archival_fallback: bool = True,
    max_clips: int | None = None,
    keep_normalized_clips: bool = False,
) -> dict[str, Any]:
    out = Path(out_dir)
    parts_dir = out / "parts"
    norm_dir = out / "normalized"
    raw_dir = out / "raw"
    parts_dir.mkdir(parents=True, exist_ok=True)
    norm_dir.mkdir(parents=True, exist_ok=True)
    raw_dir.mkdir(parents=True, exist_ok=True)

    cookies_file: Path | None = None
    cookies_b64 = os.environ.get("YTDLP_COOKIES_B64", "").strip()
    if cookies_b64:
        import base64

        cookies_file = out / ".yt_cookies.txt"
        cookies_file.write_bytes(base64.b64decode(cookies_b64))

    ordered = sorted(
        [e for e in catalog_entries if e.get("source_url") or e.get("local_path")],
        key=lambda e: (e["draw_date"], int(e["draw_index"])),
    )
    if max_clips is not None:
        ordered = ordered[:max_clips]

    max_part_bytes = int(cfg["archive"]["max_part_bytes"])
    min_h = int(cfg["archive"]["min_height"])

    part_idx = 1
    current_part_clips: list[Path] = []
    current_part_records: list[dict[str, Any]] = []
    current_part_bytes = 0
    current_part_sec = 0.0
    global_sec = 0.0

    manifest_parts: list[dict[str, Any]] = []
    manifest_draws: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []

    def flush_part() -> None:
        nonlocal part_idx, current_part_clips, current_part_records, current_part_bytes, current_part_sec
        if not current_part_clips:
            return
        part_name = f"archive_part_{part_idx:04d}.mp4"
        part_path = parts_dir / part_name
        _concat_mp4_list(current_part_clips, part_path)
        p_meta = probe_media(part_path)
        manifest_parts.append({
            "part_index": part_idx,
            "part_file": f"parts/{part_name}",
            "bytes": part_path.stat().st_size,
            "duration_sec": round(p_meta["duration_sec"], 3),
            "sha256": sha256_file(part_path),
            "draw_start": current_part_records[0]["draw_date"],
            "draw_end": current_part_records[-1]["draw_date"],
            "clip_count": len(current_part_clips),
        })
        if not keep_normalized_clips:
            for c in current_part_clips:
                c.unlink(missing_ok=True)
        part_idx += 1
        current_part_clips = []
        current_part_records = []
        current_part_bytes = 0
        current_part_sec = 0.0

    try:
        for item in ordered:
            draw_date = item["draw_date"]
            norm_path = norm_dir / f"{item['draw_index']:05d}_{draw_date}.mp4"
            raw_path: Path | None = None
            try:
                if item.get("local_path"):
                    raw_path = Path(item["local_path"])
                else:
                    raw_stem = raw_dir / f"{item['draw_index']:05d}_{draw_date}"
                    raw_path = download_video_ytdlp(item["source_url"], raw_stem, cfg, cookies_path=cookies_file)

                raw_meta = probe_media(raw_path)
                valid, reason = validate_raw_clip(raw_meta, cfg, allow_archival_fallback=allow_archival_fallback)
                if not valid:
                    skipped.append({"draw_date": draw_date, "reason": reason})
                    continue

                norm_meta = normalize_clip_ffmpeg(raw_path, norm_path, cfg, has_audio=raw_meta["has_audio"])
                clip_size = norm_path.stat().st_size
                clip_dur = float(norm_meta["duration_sec"])
                clip_hash = sha256_file(norm_path)

                if current_part_clips and (current_part_bytes + clip_size > max_part_bytes):
                    flush_part()

                part_name = f"parts/archive_part_{part_idx:04d}.mp4"
                entry_rec = {
                    "draw_index": item["draw_index"],
                    "draw_date": draw_date,
                    "whites_sorted": item["whites_sorted"],
                    "whites_drawn_order": item.get("whites_drawn_order"),
                    "red_ball": item["red_ball"],
                    "machine_era": item.get("machine_era"),
                    "source_url": item.get("source_url") or str(raw_path),
                    "source_platform": item.get("source_platform", "local"),
                    "raw_resolution": f"{raw_meta['width']}x{raw_meta['height']}",
                    "below_1080p": raw_meta["height"] < min_h,
                    "normalized_resolution": f"{norm_meta['width']}x{norm_meta['height']}",
                    "fps": norm_meta["fps"],
                    "duration_sec": round(clip_dur, 4),
                    "clip_sha256": clip_hash,
                    "part_file": part_name,
                    "part_start_sec": round(current_part_sec, 4),
                    "part_end_sec": round(current_part_sec + clip_dur, 4),
                    "global_start_sec": round(global_sec, 4),
                    "global_end_sec": round(global_sec + clip_dur, 4),
                }
                current_part_clips.append(norm_path)
                current_part_records.append(entry_rec)
                manifest_draws.append(entry_rec)

                current_part_bytes += clip_size
                current_part_sec += clip_dur
                global_sec += clip_dur
            except Exception as exc:
                skipped.append({"draw_date": draw_date, "reason": str(exc)})
            finally:
                if raw_path and raw_path.parent == raw_dir and raw_path.exists():
                    raw_path.unlink(missing_ok=True)

        flush_part()
    finally:
        if cookies_file and cookies_file.exists():
            cookies_file.unlink(missing_ok=True)
        if not keep_normalized_clips and norm_dir.exists():
            shutil.rmtree(norm_dir, ignore_errors=True)
        if raw_dir.exists():
            shutil.rmtree(raw_dir, ignore_errors=True)

    manifest = {
        "schema_version": "1.0.0",
        "total_draws": len(manifest_draws),
        "skipped_count": len(skipped),
        "total_duration_sec": round(global_sec, 4),
        "max_part_bytes": max_part_bytes,
        "parts": manifest_parts,
        "draws": manifest_draws,
        "skipped": skipped,
    }
    manifest_path = out / "archive_manifest.json"
    with manifest_path.open("w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    return manifest


def assemble_single_archive(manifest_path: str | Path, out_mp4: str | Path) -> dict[str, Any]:
    mpath = Path(manifest_path)
    with mpath.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    base_dir = mpath.parent
    part_paths = [base_dir / p["part_file"] for p in manifest["parts"]]
    if not part_paths:
        raise ValueError("Manifest contains no archive parts to assemble.")
    out_file = Path(out_mp4)
    _concat_mp4_list(part_paths, out_file)
    meta = probe_media(out_file)
    return {
        "output_file": str(out_file),
        "bytes": out_file.stat().st_size,
        "duration_sec": round(meta["duration_sec"], 3),
        "sha256": sha256_file(out_file),
    }

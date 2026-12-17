#!/usr/bin/env python3
"""Deterministic in-repo CC0 non-musical foley generator.

Synthesizes the five allowed foley assets as 48 kHz 16-bit PCM WAV bytes with
zero runtime network access and zero third-party samples. Every asset is a
single non-musical noise/transient effect (duration <= 2.5 s): no chord
progressions, no BPM loops, no harmonic pads, no vocals.

Run: python3 os/tools/generate_foley.py
Writes os/assets/foley/<asset_id>.wav and os/foley_manifest.json.
"""
from __future__ import annotations

import hashlib
import json
import math
import random
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSET_DIR = ROOT / "os" / "assets" / "foley"
MANIFEST_PATH = ROOT / "os" / "foley_manifest.json"
GENERATOR_REL = "os/tools/generate_foley.py"
SAMPLE_RATE = 48000
ALLOWED = ["impact_punch", "impact_thud", "riser_whoosh", "ui_click_tick", "hit_marker"]


def _rng(asset_id: str) -> random.Random:
    seed = int.from_bytes(hashlib.sha256(f"codered-foley-{asset_id}".encode("utf-8")).digest()[:8], "big")
    return random.Random(seed)


def _one_pole_lowpass(samples: list[float], cutoff_hz: float) -> list[float]:
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SAMPLE_RATE
    alpha = dt / (rc + dt)
    out: list[float] = []
    y = 0.0
    for x in samples:
        y += alpha * (x - y)
        out.append(y)
    return out


def _highpass(samples: list[float], cutoff_hz: float) -> list[float]:
    low = _one_pole_lowpass(samples, cutoff_hz)
    return [x - y for x, y in zip(samples, low)]


def synth(asset_id: str) -> list[float]:
    rng = _rng(asset_id)
    if asset_id == "impact_punch":
        n = int(0.35 * SAMPLE_RATE)
        noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        noise = _one_pole_lowpass(noise, 260.0)
        out = []
        for i in range(n):
            t = i / SAMPLE_RATE
            body = math.sin(2.0 * math.pi * 58.0 * t) * math.exp(-t / 0.075)
            burst = noise[i] * math.exp(-t / 0.035) * 2.2
            out.append(0.55 * body + 0.9 * burst)
        return out
    if asset_id == "impact_thud":
        n = int(0.45 * SAMPLE_RATE)
        noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        noise = _one_pole_lowpass(noise, 180.0)
        out = []
        for i in range(n):
            t = i / SAMPLE_RATE
            sub = math.sin(2.0 * math.pi * 44.0 * t) * math.exp(-t / 0.11)
            thud = noise[i] * math.exp(-t / 0.06) * 1.8
            out.append(0.7 * sub + 0.8 * thud)
        return out
    if asset_id == "riser_whoosh":
        n = int(1.2 * SAMPLE_RATE)
        noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        # Band-limited noise sweep: moving amplitude envelope only, no tonal pitch.
        out = []
        lp = 0.0
        for i in range(n):
            frac = i / max(1, n - 1)
            cutoff = 220.0 + 1800.0 * (frac ** 1.6)
            dt = 1.0 / SAMPLE_RATE
            alpha = (2.0 * math.pi * cutoff * dt) / (1.0 + 2.0 * math.pi * cutoff * dt)
            lp += alpha * (noise[i] - lp)
            env = (frac ** 1.8) * (1.0 - frac ** 8)
            out.append(lp * env * 2.4)
        return out
    if asset_id == "ui_click_tick":
        n = int(0.085 * SAMPLE_RATE)
        noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        hp = _highpass(noise, 1800.0)
        out = []
        for i in range(n):
            t = i / SAMPLE_RATE
            env = math.exp(-t / 0.008)
            out.append(hp[i] * env * 1.6)
        return out
    if asset_id == "hit_marker":
        n = int(0.25 * SAMPLE_RATE)
        noise = [rng.uniform(-1.0, 1.0) for _ in range(n)]
        hp = _highpass(noise, 2600.0)
        out = []
        for i in range(n):
            t = i / SAMPLE_RATE
            ping = math.sin(2.0 * math.pi * 2100.0 * t) * math.exp(-t / 0.028) * 0.45
            tick = hp[i] * math.exp(-t / 0.012) * 0.8
            out.append(ping + tick)
        return out
    raise ValueError(f"unknown foley asset_id {asset_id!r}")


def _to_wav_bytes(samples: list[float]) -> bytes:
    frames = bytearray()
    for x in samples:
        clamped = max(-1.0, min(1.0, x))
        frames.extend(struct.pack("<h", int(round(clamped * 32767.0))))
    import io

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def build() -> dict:
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    entries = []
    for asset_id in ALLOWED:
        samples = synth(asset_id)
        duration_s = round(len(samples) / SAMPLE_RATE, 4)
        if duration_s > 2.5:
            raise SystemExit(f"{asset_id}: duration {duration_s}s > 2.5s")
        wav_bytes = _to_wav_bytes(samples)
        out_path = ASSET_DIR / f"{asset_id}.wav"
        out_path.write_bytes(wav_bytes)
        entries.append({
            "asset_id": asset_id,
            "relative_path": f"os/assets/foley/{asset_id}.wav",
            "sha256": hashlib.sha256(wav_bytes).hexdigest(),
            "cc0": True,
            "origin": "in_repo_deterministic_synthesis",
            "generator_script": GENERATOR_REL,
            "duration_s": duration_s,
            "is_musical": False,
            "contains_vocals": False,
            "melodic_notes_count": 0,
        })
    manifest = {
        "schema_version": "2026.12.1",
        "license": "CC0-1.0",
        "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
        "entries_allowed": list(ALLOWED),
        "entries": entries,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    m = build()
    print(f"foley assets generated: {len(m['entries'])}")
    for e in m["entries"]:
        print(f"  {e['asset_id']} {e['duration_s']}s sha256={e['sha256']}")

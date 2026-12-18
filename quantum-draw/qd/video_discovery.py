from __future__ import annotations

import json
import re
import subprocess
from datetime import datetime
from pathlib import Path
from typing import Any

import requests

from qd.rules_and_data import DrawRecord


EXCLUDE_TITLE_KEYWORDS = (
    "double play",
    "millionaire",
    "xs & os",
    "xs&os",
    "lotto america",
    "2by2",
    "nascar",
    "winner",
    "powerball first",
    "how to play",
    "rockin",
    "promo",
    "trailer",
    "jackpot alert",
    "#shorts",
)

DATE_PATTERNS = (
    re.compile(r"\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b"),
    re.compile(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b"),
    re.compile(r"\b(\d{1,2})[-/](\d{1,2})[-/](\d{2})\b"),
)


def parse_draw_date_from_title(title: str) -> str | None:
    lowered = title.lower()
    if "powerball" not in lowered:
        return None
    if any(bad in lowered for bad in EXCLUDE_TITLE_KEYWORDS):
        return None
    for pat in DATE_PATTERNS:
        m = pat.search(title)
        if not m:
            continue
        g1, g2, g3 = m.groups()
        try:
            if len(g1) == 4:
                dt = datetime(int(g1), int(g2), int(g3))
            elif len(g3) == 4:
                dt = datetime(int(g3), int(g1), int(g2))
            else:
                year = 2000 + int(g3)
                dt = datetime(year, int(g1), int(g2))
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def list_youtube_channel_videos(channel_url: str, max_items: int | None = None) -> list[dict[str, Any]]:
    cmd = [
        "yt-dlp",
        "--flat-playlist",
        "--dump-single-json",
        "--no-warnings",
    ]
    if max_items is not None:
        cmd.extend(["--playlist-end", str(max_items)])
    cmd.append(channel_url)
    proc = subprocess.run(cmd, check=True, capture_output=True, text=True)
    payload = json.loads(proc.stdout)
    entries = payload.get("entries") or []
    results: list[dict[str, Any]] = []
    for entry in entries:
        vid_id = entry.get("id")
        title = entry.get("title") or ""
        url = entry.get("url") or (f"https://www.youtube.com/watch?v={vid_id}" if vid_id else None)
        if not url or not title:
            continue
        if not url.startswith("http"):
            url = f"https://www.youtube.com/watch?v={url}"
        results.append({
            "id": vid_id,
            "title": title,
            "url": url,
            "duration": entry.get("duration"),
            "upload_date": entry.get("upload_date"),
            "platform": "youtube",
        })
    return results


def search_internet_archive(draw_date: str, search_url: str, timeout: int = 20) -> list[dict[str, Any]]:
    query = f'title:("Powerball" AND "{draw_date}") AND mediatype:(movies)'
    try:
        resp = requests.get(
            search_url,
            params={
                "q": query,
                "fl[]": ["identifier", "title", "date"],
                "rows": 5,
                "output": "json",
            },
            timeout=timeout,
        )
        resp.raise_for_status()
        docs = resp.json().get("response", {}).get("docs", [])
        return [
            {
                "id": d.get("identifier"),
                "title": d.get("title", ""),
                "url": f"https://archive.org/details/{d['identifier']}",
                "duration": None,
                "platform": "internet_archive",
            }
            for d in docs
            if d.get("identifier")
        ]
    except requests.RequestException:
        return []


def match_videos_to_draws(
    draws: list[DrawRecord],
    channel_entries: list[dict[str, Any]],
    min_dur: float = 20.0,
    max_dur: float = 240.0,
    site_supplement_map: dict[str, str] | None = None,
    use_archive_fallback: bool = False,
    archive_url: str = "https://archive.org/advancedsearch.php",
) -> dict[str, Any]:
    by_date: dict[str, list[dict[str, Any]]] = {}
    for entry in channel_entries:
        parsed_date = parse_draw_date_from_title(entry["title"])
        if not parsed_date:
            continue
        dur = entry.get("duration")
        if dur is not None and not (min_dur <= float(dur) <= max_dur):
            continue
        score = 10
        if "1059" in entry["title"].lower() or "et" in entry["title"].lower():
            score += 2
        if dur is not None and 35 <= float(dur) <= 90:
            score += 3
        candidate = dict(entry)
        candidate["score"] = score
        by_date.setdefault(parsed_date, []).append(candidate)

    catalog: list[dict[str, Any]] = []
    missing_dates: list[str] = []

    for rec in draws:
        candidates = sorted(by_date.get(rec.draw_date, []), key=lambda c: c["score"], reverse=True)
        chosen: dict[str, Any] | None = candidates[0] if candidates else None
        if chosen is None and site_supplement_map and rec.draw_date in site_supplement_map:
            chosen = {
                "id": f"site-{rec.draw_date}",
                "title": f"Powerball {rec.draw_date} (powerball.com)",
                "url": site_supplement_map[rec.draw_date],
                "duration": None,
                "platform": "powerball_site",
            }
        if chosen is None and use_archive_fallback:
            ia = search_internet_archive(rec.draw_date, archive_url)
            if ia:
                chosen = ia[0]

        if chosen is None:
            missing_dates.append(rec.draw_date)

        catalog.append({
            "draw_index": rec.draw_index,
            "draw_date": rec.draw_date,
            "whites_sorted": rec.whites_sorted,
            "whites_drawn_order": rec.whites_drawn_order,
            "red_ball": rec.red_ball,
            "machine_era": rec.machine_era,
            "source_url": chosen["url"] if chosen else None,
            "source_title": chosen["title"] if chosen else None,
            "source_platform": chosen["platform"] if chosen else None,
            "estimated_duration_sec": chosen.get("duration") if chosen else None,
        })

    return {
        "total_draws": len(draws),
        "matched_count": len(draws) - len(missing_dates),
        "missing_count": len(missing_dates),
        "missing_dates": missing_dates,
        "catalog": catalog,
    }


def save_video_catalog(catalog_payload: dict[str, Any], out_path: str | Path) -> Path:
    p = Path(out_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("w", encoding="utf-8") as fh:
        json.dump(catalog_payload, fh, indent=2)
    return p

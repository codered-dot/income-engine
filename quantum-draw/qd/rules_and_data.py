from __future__ import annotations

import csv
import io
import json
from dataclasses import asdict, dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Any

import requests


VERIFIED_RULE_HISTORY: list[dict[str, Any]] = [
    {
        "effective_sales_date": "1992-04-19",
        "first_draw_date": "1992-04-22",
        "white_count": 5,
        "white_max": 45,
        "red_count": 1,
        "red_max": 45,
        "jackpot_odds": 54979155,
        "notes": "Powerball launches replacing Lotto America.",
    },
    {
        "effective_sales_date": "1997-11-02",
        "first_draw_date": "1997-11-05",
        "white_count": 5,
        "white_max": 49,
        "red_count": 1,
        "red_max": 42,
        "jackpot_odds": 80089128,
        "notes": "White pool 45->49, red pool 45->42, cash option added.",
    },
    {
        "effective_sales_date": "2001-03-04",
        "first_draw_date": "2001-03-07",
        "white_count": 5,
        "white_max": 49,
        "red_count": 1,
        "red_max": 42,
        "jackpot_odds": 80089128,
        "notes": "Power Play multiplier introduced.",
    },
    {
        "effective_sales_date": "2002-10-06",
        "first_draw_date": "2002-10-09",
        "white_count": 5,
        "white_max": 53,
        "red_count": 1,
        "red_max": 42,
        "jackpot_odds": 120526770,
        "notes": "White pool 49->53.",
    },
    {
        "effective_sales_date": "2005-08-28",
        "first_draw_date": "2005-08-31",
        "white_count": 5,
        "white_max": 55,
        "red_count": 1,
        "red_max": 42,
        "jackpot_odds": 146107962,
        "notes": "White pool 53->55.",
    },
    {
        "effective_sales_date": "2009-01-04",
        "first_draw_date": "2009-01-07",
        "white_count": 5,
        "white_max": 59,
        "red_count": 1,
        "red_max": 39,
        "jackpot_odds": 195249054,
        "notes": "Florida joins; studio moves to Universal Orlando.",
    },
    {
        "effective_sales_date": "2012-01-15",
        "first_draw_date": "2012-01-18",
        "white_count": 5,
        "white_max": 59,
        "red_count": 1,
        "red_max": 35,
        "jackpot_odds": 175223510,
        "notes": "Price $1->$2; red pool 39->35; drawings move to Tallahassee.",
    },
    {
        "effective_sales_date": "2015-10-04",
        "first_draw_date": "2015-10-07",
        "white_count": 5,
        "white_max": 69,
        "red_count": 1,
        "red_max": 26,
        "jackpot_odds": 292201338,
        "notes": "Current matrix begins: white 59->69, red 35->26, 10x Power Play <=$150M.",
    },
    {
        "effective_sales_date": "2020-09-30",
        "first_draw_date": "2020-09-30",
        "white_count": 5,
        "white_max": 69,
        "red_count": 1,
        "red_max": 26,
        "jackpot_odds": 292201338,
        "notes": "Hardware upgrade: Smartplay Halogen (rubber) -> Halogen II (50mm foam balls).",
    },
    {
        "effective_sales_date": "2021-08-23",
        "first_draw_date": "2021-08-23",
        "white_count": 5,
        "white_max": 69,
        "red_count": 1,
        "red_max": 26,
        "jackpot_odds": 292201338,
        "notes": "Monday drawings added (3x/wk) + Double Play secondary drawing introduced.",
    },
    {
        "effective_sales_date": "2026-07-21",
        "first_draw_date": "2026-07-22",
        "white_count": 5,
        "white_max": 69,
        "red_count": 1,
        "red_max": 26,
        "jackpot_odds": 292201338,
        "notes": "UK National Lottery joins sales; number matrix unchanged.",
    },
]


@dataclass
class DrawRecord:
    draw_index: int
    draw_date: str
    day_of_week: str
    whites_sorted: list[int]
    whites_drawn_order: list[int] | None
    red_ball: int
    multiplier: int | None
    machine_era: str
    schedule_era: str
    source_verified: bool
    sources: list[str]

    def validate(self, white_max: int = 69, red_max: int = 26) -> None:
        if len(self.whites_sorted) != 5 or len(set(self.whites_sorted)) != 5:
            raise ValueError(f"Invalid white balls for {self.draw_date}: {self.whites_sorted}")
        if not all(1 <= b <= white_max for b in self.whites_sorted):
            raise ValueError(f"White ball out of range [1..{white_max}] on {self.draw_date}: {self.whites_sorted}")
        if self.whites_sorted != sorted(self.whites_sorted):
            raise ValueError(f"whites_sorted not sorted on {self.draw_date}: {self.whites_sorted}")
        if self.whites_drawn_order is not None:
            if sorted(self.whites_drawn_order) != self.whites_sorted:
                raise ValueError(
                    f"whites_drawn_order mismatch on {self.draw_date}: "
                    f"{self.whites_drawn_order} vs {self.whites_sorted}"
                )
        if not (1 <= self.red_ball <= red_max):
            raise ValueError(f"Red ball out of range [1..{red_max}] on {self.draw_date}: {self.red_ball}")


def _parse_iso_date(raw: str) -> str:
    raw = raw.strip()
    if "T" in raw:
        raw = raw.split("T", 1)[0]
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m-%d-%Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    raise ValueError(f"Unrecognized date format: {raw!r}")


def _classify_eras(iso_date: str, foam_date: str = "2020-09-30", monday_date: str = "2021-08-23") -> tuple[str, str]:
    machine_era = "halogen_rubber" if iso_date < foam_date else "halogen2_foam"
    schedule_era = "2x_week" if iso_date < monday_date else "3x_week"
    return machine_era, schedule_era


def parse_ny_json_rows(rows: list[dict[str, Any]], start_date: str = "2015-10-07") -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for row in rows:
        raw_date = row.get("draw_date") or row.get("Draw Date")
        raw_nums = row.get("winning_numbers") or row.get("Winning Numbers")
        if not raw_date or not raw_nums:
            continue
        iso = _parse_iso_date(str(raw_date))
        if iso < start_date:
            continue
        parts = [int(tok) for tok in str(raw_nums).strip().split()]
        if len(parts) != 6:
            raise ValueError(f"Expected 6 numbers in NY record on {iso}, got {raw_nums!r}")
        whites = sorted(parts[:5])
        red = parts[5]
        mult_raw = row.get("multiplier") or row.get("Multiplier")
        mult = int(mult_raw) if mult_raw not in (None, "", "null") else None
        out[iso] = {
            "draw_date": iso,
            "whites_sorted": whites,
            "red_ball": red,
            "multiplier": mult,
            "source": "ny_open_data",
        }
    return out


def parse_tx_csv_text(csv_text: str, start_date: str = "2015-10-07") -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    reader = csv.reader(io.StringIO(csv_text))
    for row in reader:
        if not row or len(row) < 10:
            continue
        if row[0].strip().lower() != "powerball":
            continue
        try:
            month, day, year = int(row[1]), int(row[2]), int(row[3])
            iso = date(year, month, day).strftime("%Y-%m-%d")
        except ValueError:
            continue
        if iso < start_date:
            continue
        drawn_whites = [int(row[i]) for i in range(4, 9)]
        red = int(row[9])
        mult = int(row[10]) if len(row) > 10 and row[10].strip().isdigit() else None
        out[iso] = {
            "draw_date": iso,
            "whites_sorted": sorted(drawn_whites),
            "whites_drawn_order": drawn_whites,
            "red_ball": red,
            "multiplier": mult,
            "source": "texas_lottery",
        }
    return out


def fetch_ny_draws(cfg: dict[str, Any], timeout: int = 30) -> dict[str, dict[str, Any]]:
    start_date = cfg["game"]["start_date"]
    headers = {"User-Agent": "QuantumDrawAnalyzer/1.0 (+research)"}
    ny_json_url = cfg["sources"]["ny_json_url"]
    try:
        all_rows: list[dict[str, Any]] = []
        offset = 0
        limit = 50000
        while True:
            resp = requests.get(
                ny_json_url,
                params={"$limit": limit, "$offset": offset, "$order": "draw_date ASC"},
                headers=headers,
                timeout=timeout,
            )
            resp.raise_for_status()
            batch = resp.json()
            if not batch:
                break
            all_rows.extend(batch)
            if len(batch) < limit:
                break
            offset += limit
        return parse_ny_json_rows(all_rows, start_date=start_date)
    except requests.RequestException:
        resp = requests.get(cfg["sources"]["ny_csv_url"], headers=headers, timeout=timeout)
        resp.raise_for_status()
        reader = csv.DictReader(io.StringIO(resp.text))
        return parse_ny_json_rows(list(reader), start_date=start_date)


def fetch_tx_draws(cfg: dict[str, Any], timeout: int = 30) -> dict[str, dict[str, Any]]:
    start_date = cfg["game"]["start_date"]
    headers = {"User-Agent": "QuantumDrawAnalyzer/1.0 (+research)"}
    try:
        resp = requests.get(cfg["sources"]["tx_csv_url"], headers=headers, timeout=timeout)
        resp.raise_for_status()
        return parse_tx_csv_text(resp.text, start_date=start_date)
    except requests.RequestException:
        return {}


def reconcile_and_build_draws(
    ny_map: dict[str, dict[str, Any]],
    tx_map: dict[str, dict[str, Any]],
    cfg: dict[str, Any],
) -> list[DrawRecord]:
    all_dates = sorted(set(ny_map.keys()) | set(tx_map.keys()))
    foam_date = cfg["game"]["foam_transition_date"]
    monday_date = cfg["game"]["monday_draw_start_date"]
    white_max = int(cfg["game"]["white_max"])
    red_max = int(cfg["game"]["red_max"])

    records: list[DrawRecord] = []
    for idx, iso in enumerate(all_dates, start=1):
        ny = ny_map.get(iso)
        tx = tx_map.get(iso)
        sources: list[str] = []
        if ny and tx:
            if ny["whites_sorted"] != tx["whites_sorted"] or ny["red_ball"] != tx["red_ball"]:
                raise ValueError(
                    f"Source conflict on {iso}: NY={ny['whites_sorted']}+{ny['red_ball']} "
                    f"vs TX={tx['whites_sorted']}+{tx['red_ball']}"
                )
            sources = ["ny_open_data", "texas_lottery"]
            verified = True
            primary = tx
            mult = ny["multiplier"] if ny["multiplier"] is not None else tx["multiplier"]
        elif ny:
            sources = ["ny_open_data"]
            verified = False
            primary = ny
            mult = ny["multiplier"]
        else:
            assert tx is not None
            sources = ["texas_lottery"]
            verified = False
            primary = tx
            mult = tx["multiplier"]

        machine_era, schedule_era = _classify_eras(iso, foam_date=foam_date, monday_date=monday_date)
        dow = datetime.strptime(iso, "%Y-%m-%d").strftime("%a")
        rec = DrawRecord(
            draw_index=idx,
            draw_date=iso,
            day_of_week=dow,
            whites_sorted=primary["whites_sorted"],
            whites_drawn_order=tx["whites_drawn_order"] if tx else None,
            red_ball=primary["red_ball"],
            multiplier=mult,
            machine_era=machine_era,
            schedule_era=schedule_era,
            source_verified=verified,
            sources=sources,
        )
        rec.validate(white_max=white_max, red_max=red_max)
        records.append(rec)
    return records


def save_canonical_draws(records: list[DrawRecord], out_dir: str | Path) -> dict[str, str]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    json_path = out / "draws_canonical.json"
    csv_path = out / "draws_canonical.csv"
    rules_path = out / "rule_history.json"

    with json_path.open("w", encoding="utf-8") as fh:
        json.dump([asdict(r) for r in records], fh, indent=2)

    with csv_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow([
            "draw_index",
            "draw_date",
            "day_of_week",
            "w1",
            "w2",
            "w3",
            "w4",
            "w5",
            "red_ball",
            "drawn_order",
            "multiplier",
            "machine_era",
            "schedule_era",
            "source_verified",
        ])
        for r in records:
            order_str = "-".join(map(str, r.whites_drawn_order)) if r.whites_drawn_order else ""
            writer.writerow([
                r.draw_index,
                r.draw_date,
                r.day_of_week,
                *r.whites_sorted,
                r.red_ball,
                order_str,
                r.multiplier if r.multiplier is not None else "",
                r.machine_era,
                r.schedule_era,
                int(r.source_verified),
            ])

    with rules_path.open("w", encoding="utf-8") as fh:
        json.dump(
            {
                "verified_on": "2026-12-18",
                "target_matrix_start_draw": "2015-10-07",
                "target_matrix_sales_start": "2015-10-04",
                "current_matrix": "5/69 + 1/26",
                "eurojackpot_comparison": "Eurojackpot changed 2/10 -> 2/12 on 2022-03-25; Powerball kept 5/69 + 1/26 unchanged.",
                "history": VERIFIED_RULE_HISTORY,
            },
            fh,
            indent=2,
        )

    return {"json": str(json_path), "csv": str(csv_path), "rules": str(rules_path)}


def load_canonical_draws(path: str | Path) -> list[DrawRecord]:
    p = Path(path)
    with p.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return [DrawRecord(**item) for item in raw]

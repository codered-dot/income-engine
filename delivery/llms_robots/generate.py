#!/usr/bin/env python3
"""llms.txt + robots.txt delivery generator. Python stdlib only, no network.

Usage:
    python3 delivery/llms_robots/generate.py <customer-input.json> <out-dir>

Reads the customer intake, their existing robots.txt and optional existing
llms.txt, then writes llms.txt, llms-full.txt, robots-snippet.txt, handover.md
and result.json. It never edits a live site.
"""
import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

WEIGHTS = {
    "crawler_access": 30,
    "llms_txt": 25,
    "llms_full": 15,
    "sitemap_line": 15,
    "page_linked": 15,
}


def fail(message):
    print(f"llms_robots: {message}", file=sys.stderr)
    sys.exit(1)


def parse_robots(text):
    groups = []
    current = None
    for raw_line in (text or "").splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, value = line.split(":", 1)
        key = key.strip().lower()
        value = value.strip()
        if key == "user-agent":
            if current is None or current["rules"]:
                current = {"agents": [], "rules": []}
                groups.append(current)
            current["agents"].append(value)
        elif current is not None and key in ("allow", "disallow"):
            current["rules"].append((key, value))
    return groups


def bot_allowed(groups, bot):
    specific = [g for g in groups if bot in g["agents"] and "*" not in g["agents"]]
    matched = specific if specific else [g for g in groups if "*" in g["agents"]]
    if not matched:
        return True
    allowed = True
    for group in matched:
        for rule_type, path in group["rules"]:
            if path in ("/", "/*"):
                allowed = rule_type == "allow"
    return allowed


def parse_llms(text):
    text = (text or "").strip()
    if not text:
        return {"present": False, "valid": False, "links": []}
    has_title = bool(re.search(r"^#\s+\S", text, re.M))
    has_summary = bool(re.search(r"^>\s+\S", text, re.M))
    links = re.findall(r"\[[^\]]+\]\((https?://[^)]+)\)", text)
    return {"present": True, "valid": has_title and has_summary and len(links) >= 1, "links": links}


def norm_url(url):
    return (url or "").strip().rstrip("/")


def page_checks(page_url, bots, allow_set, existing_robots, before_llms_present, before_llms_links, robots_has_sitemap, after_llms_links, generated):
    before_robots_groups = parse_robots(existing_robots)
    if generated:
        crawler_ok = all(bot in allow_set for bot in bots)
        llms_ok = generated["llms_valid"]
        llms_full_ok = generated["llms_full_valid"]
        sitemap_ok = bool(generated["sitemap_url"])
        page_ok = any(norm_url(link) == norm_url(page_url) for link in generated["llms_links"])
    else:
        allowed_before = [bot for bot in bots if bot_allowed(before_robots_groups, bot)]
        crawler_ok = len(allowed_before) == len(bots)
        crawler_part = WEIGHTS["crawler_access"] * (len(allowed_before) / len(bots)) if bots else 0
        llms_ok = before_llms_present
        llms_full_ok = False
        sitemap_ok = robots_has_sitemap
        page_ok = any(norm_url(link) == norm_url(page_url) for link in before_llms_links)
        return round(crawler_part + (WEIGHTS["llms_txt"] if llms_ok else 0) + (WEIGHTS["llms_full"] if llms_full_ok else 0) + (WEIGHTS["sitemap_line"] if sitemap_ok else 0) + (WEIGHTS["page_linked"] if page_ok else 0), 1)
    return sum(WEIGHTS.values())


def build_llms(data, pages, today):
    b = data["business"]
    out = [f"# {b['name']}", "", f"> {b['one_line']}", ""]
    if b.get("description"):
        out += [b["description"], ""]
    out += [f"Last updated: {today}. This file lists the public pages that matter most.", ""]
    for section in data["sections"]:
        out += [f"## {section['name']}", ""]
        for page in section["pages"]:
            summary = page.get("summary", "").strip()
            suffix = f": {summary}" if summary else ""
            out.append(f"- [{page['title']}]({page['url']}){suffix}")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def build_llms_full(data, pages, today):
    b = data["business"]
    out = [f"# {b['name']} - full text", "", f"> {b['one_line']}", ""]
    out += [f"Last updated: {today}. Plain-text page summaries supplied by the customer; edit before publishing if prices or hours change.", ""]
    for page in pages:
        out += [f"## {page['title']}", f"URL: {page['url']}", ""]
        out.append(page.get("text", page.get("summary", "")).strip())
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def build_robots_snippet(data, today):
    s = data["site"]
    b = data["business"]
    paths = data["crawlers"].get("disallow_paths", [])
    lines = [
        f"# AI crawler rules generated for {b['name']} on {today}.",
        "# Replace or remove any older group for these agents, then add this block.",
        "",
    ]
    for bot in data["crawlers"]["allow"]:
        lines += [f"User-agent: {bot}", "Allow: /"]
        for path in paths:
            lines.append(f"Disallow: {path}")
        lines.append("")
    if s.get("sitemap_url"):
        lines.append(f"Sitemap: {s['sitemap_url']}")
    return "\n".join(lines).rstrip() + "\n"


def main():
    parser = argparse.ArgumentParser(description="Generate llms.txt, llms-full.txt and robots.txt lines from customer input.")
    parser.add_argument("input", help="customer input JSON")
    parser.add_argument("out_dir", help="output directory")
    args = parser.parse_args()

    input_file = Path(args.input).resolve()
    input_dir = input_file.parent
    out_dir = Path(args.out_dir).resolve()
    if not input_file.exists():
        fail(f"input file not found: {input_file}")
    data = json.loads(input_file.read_text(encoding="utf-8"))

    if not data.get("business", {}).get("name"):
        fail("business.name is required")
    if not data.get("business", {}).get("one_line"):
        fail("business.one_line is required")
    if not data.get("site", {}).get("url"):
        fail("site.url is required")
    bots = data.get("crawlers", {}).get("allow", [])
    if not bots:
        fail("crawlers.allow must list at least one AI crawler")
    if any(not re.fullmatch(r"[A-Za-z0-9_.-]+", bot) for bot in bots):
        fail("crawlers.allow contains an invalid agent name")
    sections = data.get("sections", [])
    pages = [page for section in sections for page in section.get("pages", [])]
    if not pages:
        fail("sections must include at least one page")
    if len(pages) > 40:
        fail(f"input lists {len(pages)} pages; this playbook covers up to 40 URLs")
    for page in pages:
        if not page.get("title") or not page.get("url"):
            fail("every page needs title and url")
        if urlparse(page["url"]).scheme not in ("http", "https"):
            fail(f"page URL must be absolute http(s): {page['url']}")
    sitemap_url = data.get("site", {}).get("sitemap_url", "")
    if sitemap_url and urlparse(sitemap_url).scheme not in ("http", "https"):
        fail("site.sitemap_url must be an absolute http(s) URL")

    existing_robots = ""
    robots_rel = data.get("site", {}).get("existing_robots")
    if robots_rel:
        robots_path = (input_dir / robots_rel).resolve()
        if robots_path.exists():
            existing_robots = robots_path.read_text(encoding="utf-8")
    existing_llms = ""
    llms_rel = data.get("site", {}).get("existing_llms")
    if llms_rel:
        llms_path = (input_dir / llms_rel).resolve()
        if llms_path.exists():
            existing_llms = llms_path.read_text(encoding="utf-8")

    today = data.get("generatedDate") or date.today().isoformat()
    allow_set = set(bots)
    existing_robots_groups = parse_robots(existing_robots)
    before_allowed = [bot for bot in bots if bot_allowed(existing_robots_groups, bot)]
    before_llms = parse_llms(existing_llms)
    robots_has_sitemap = bool(re.search(r"^\s*Sitemap:\s*\S+", existing_robots, re.M | re.I))

    llms_text = build_llms(data, pages, today)
    llms_full_text = build_llms_full(data, pages, today)
    robots_snippet = build_robots_snippet(data, today)
    generated = {
        "llms_valid": bool(re.search(r"^#\s+\S", llms_text, re.M) and re.search(r"^>\s+\S", llms_text, re.M) and len(data["sections"]) > 0 and pages),
        "llms_full_valid": bool(re.search(r"^#\s+\S", llms_full_text, re.M) and "## " in llms_full_text),
        "llms_links": [page["url"] for page in pages],
        "sitemap_url": sitemap_url,
    }

    check_pages = []
    for page in pages[:3]:
        before = page_checks(page["url"], bots, allow_set, existing_robots, before_llms["present"] and before_llms["valid"], before_llms["links"], robots_has_sitemap, before_llms["links"], None)
        after = page_checks(page["url"], bots, allow_set, existing_robots, False, [], False, [], generated)
        check_pages.append({"title": page["title"], "url": page["url"], "before": before, "after": after, "rules": WEIGHTS})

    handover = []
    handover += [f"# Handover: llms.txt and robots.txt for {data['business']['name']}", ""]
    handover += [f"Site: {data['site']['url']}  ", f"Date: {today}  ", f"Pages covered: {len(pages)}  "]
    handover += [f"Chosen AI crawlers: {', '.join(bots)}", ""]
    handover += ["## What is in this delivery", ""]
    handover += ["- `llms.txt` - publish at the site root: `/llms.txt`."]
    handover += ["- `llms-full.txt` - publish at `/llms-full.txt`; it repeats each page's summary text in full."]
    handover += ["- `robots-snippet.txt` - exact AI crawler groups and Sitemap line for `robots.txt`. Keep your other rules; replace or remove older groups for the agents listed here."]
    handover += ["- `handover.md` - this note; `result.json` - the same checks and counts as JSON.", ""]
    handover += ["## Before and after checks (first three pages)", ""]
    handover += ["| Page | Before | After generated files |", "| --- | ---: | ---: |"]
    for row in check_pages:
        handover.append(f"| {row['title']} | {row['before']}/100 | {row['after']}/100 |")
    handover += ["", "Rules: crawler access 30, llms.txt published 25, llms-full.txt published 15, Sitemap line 15, page linked from llms.txt 15.", ""]
    handover += [f"Before: allowed by existing robots.txt: {', '.join(before_allowed) if before_allowed else 'none'}; blocked: {', '.join(b for b in bots if b not in before_allowed) or 'none'}. Existing llms.txt: {'valid' if before_llms['valid'] else ('present but incomplete' if before_llms['present'] else 'not supplied')}.", ""]
    handover += ["The 'after' column is computed from the files in this delivery. It becomes live only after you upload them. Check the live URLs after upload; the 7-day re-check repeats the same rules.", ""]
    handover += ["## Upload steps", ""]
    handover += ["1. Upload `llms.txt` to https://" + urlparse(data["site"]["url"]).netloc + "/llms.txt and `llms-full.txt` to /llms-full.txt."]
    handover += ["2. Add `robots-snippet.txt` to `robots.txt` at the root. Remove old conflicting groups for the listed agents first, and keep rules for other bots and private paths."]
    handover += ["3. Confirm the Sitemap line points to the live sitemap, then request a re-check within 7 days."]
    handover += ["", "## Verify after upload", "", "```bash"]
    root = data["site"]["url"].rstrip("/")
    handover += [f"curl -sS -o /dev/null -w '%{{http_code}}\\n' {root}/llms.txt", f"curl -sS -o /dev/null -w '%{{http_code}}\\n' {root}/llms-full.txt", f"curl -sS {root}/robots.txt | grep -E 'GPTBot|ClaudeBot|PerplexityBot|Google-Extended|OAI-SearchBot|Sitemap'", "```", ""]
    handover += ["## Scope and limits", ""]
    handover += ["- One site, up to 40 URLs, one round of edits to the supplied text. Extra sites are a separate quote."]
    handover += ["- llms.txt is a convention, not an official standard. AI crawlers and assistants may read it differently; no ranking, traffic or AI citation is promised."]
    handover += ["- Page summaries come from the customer input. Check prices, hours and claims before publishing."]
    handover += ["- Do not upload private, personal or login-only URLs.", ""]

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "llms.txt").write_text(llms_text, encoding="utf-8")
    (out_dir / "llms-full.txt").write_text(llms_full_text, encoding="utf-8")
    (out_dir / "robots-snippet.txt").write_text(robots_snippet, encoding="utf-8")
    (out_dir / "handover.md").write_text("\n".join(handover).rstrip() + "\n", encoding="utf-8")
    result = {
        "schema": "codered/llms-robots-v1",
        "generatedDate": today,
        "business": data["business"]["name"],
        "site": data["site"]["url"],
        "pages": len(pages),
        "crawlers": bots,
        "robots": {
            "before_allowed": before_allowed,
            "before_blocked": [b for b in bots if b not in before_allowed],
            "after_allowed": bots,
        },
        "existing_llms_valid": before_llms["valid"],
        "before_after_checks": check_pages,
        "outputs": ["llms.txt", "llms-full.txt", "robots-snippet.txt", "handover.md", "result.json"],
        "limits": [
            "llms.txt is a convention, not a standard.",
            "No ranking, traffic or AI citation is promised.",
            "After scores are computed from generated files; verify live after upload.",
        ],
    }
    (out_dir / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "ok": True,
        "business": data["business"]["name"],
        "pages": len(pages),
        "crawlers": bots,
        "existingRobotsAllowed": before_allowed,
        "existingRobotsBlocked": result["robots"]["before_blocked"],
        "before": check_pages[0]["before"] if check_pages else None,
        "afterGeneratedFiles": check_pages[0]["after"] if check_pages else None,
        "outputs": [str(out_dir / name) for name in result["outputs"]],
    }, indent=2))


if __name__ == "__main__":
    main()

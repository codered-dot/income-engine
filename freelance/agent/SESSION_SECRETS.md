# Platform session secrets (names only)

No cookie value, password or session token belongs in git, chat or a commit. Store session values
only as GitHub repository secrets (Settings → Secrets and variables → Actions). The workflows read
the secret by name.

| Secret name | Platform | Status on 2026-12-16 | How to refresh |
| --- | --- | --- | --- |
| `FREELANCERMAP_COOKIE` | freelancermap.de | **Stored.** Used by the live search and the legal logged-in application form that produced D05. | Sign in to freelancermap.de with the owner's email magic link. In the browser devtools open Application → Cookies for `www.freelancermap.de` (or export a Netscape cookie jar) and copy the `Cookie` header, including `PHPSESSID`. Replace the repository secret value. If the session expires, repeat and re-run the workflow. |
| `PEOPLEPERHOUR_COOKIE` | PeoplePerHour | **Not stored.** The owner could not complete sign-in on 2026-12-16; PeoplePerHour stays manual-only for now. | If the owner signs in later, complete the guided sign-in card in the browser. Copy the `Cookie` header for `www.peopleperhour.com` (including `PHPSESSID`) into the repository secret `PEOPLEPERHOUR_COOKIE`, never a file. Refresh by signing out/in and replacing the secret. If PeoplePerHour shows a CAPTCHA or blocks the form, do not store or automate; keep the human-safe queue/manual path. |
| `FREELANCER_COOKIE` | Freelancer.com | **Reserved name only, not stored.** | Do not store or use a session for automation: User Agreement §33 bans robot/spider/scraper/automated access including the API without written permission. Manual-safe queue only. |
| `TWINE_COOKIE` | Twine | **Reserved name only, not stored.** | Do not store or use a Twine session at all: Twine bans automated login, browsing, drafting or sending; permanent suspension. Manual only. |
| `UPWORK_COOKIE` | Upwork | **Reserved name only, not stored.** | Do not use without an approved API/MCP path and explicit human confirmation. Upwork bans unauthorized bots/scripts/browser automation. Manual-safe queue only. |
| `MALT_COOKIE` | Malt | **Reserved name only, not stored.** | No confirmed Malt account and no public listings; Malt bans scraping/bots. Needs Master to confirm the account and send a client invitation first. |

## Rules

- Only secret **names** appear in git. Values stay in GitHub secrets and the browser.
- The browser session the owner completes is the only source for a new cookie value.
- Never type a site password into a message, a repo file or a command.
- Banned channels stay manual: write the exact send in `freelance/sent/queue/` with the rule name,
  URL and quote, and let the account owner press send.
- To check a stored cookie without printing it in logs, use it only inside a command that writes
  evidence to `/tmp` or the workflow; never echo the header.

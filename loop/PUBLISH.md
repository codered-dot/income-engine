# Publishing: one episode, ten links

One run makes one Short and one Long. Both go to all five platforms:
YouTube, Rumble, Dailymotion, TikTok and Odysee. That is ten live links.

## The one command

```bash
node loop/broadcast.mjs --episode stream/episodes/<episode-folder>
```

The loop runs it by itself. To publish the newest episode folder that still has
a platform left:

```bash
node loop/broadcast.mjs --latest
```

Flags:

| flag | what it does |
| --- | --- |
| `--episode <dir>` | the folder with the videos, `seo.json` and the thumbnail |
| `--latest` | the newest folder under `stream/episodes/` that is not fully published |
| `--platforms youtube,rumble` | only these platforms (default: all five) |
| `--dry-run` | say what would go where, upload nothing |
| `--allow-long-under-8` | let a Long under 8 minutes through, handover episode only |

The command prints the links, writes `loop/reports/<episode>-<time>.json` and
`.md`, writes `loop/last-broadcast.json`, and appends one line per video to
`loop/publish-log.jsonl`.

## What it does on its own

- closes a cookie banner or a welcome modal
- uses the hidden file input behind a drop zone, on purpose: it is the input the page itself uses
- waits for a slow upload, then waits again for a field that arrives late
- retries once from a fresh page load after a timeout
- ticks both Rumble consent boxes and picks the non-exclusive licence
- reads the live address from the page, from a link on the page, or from the text
- stops one platform on a captcha or an expired cookie, logs the page text and a
  screenshot in `loop/.shots`, and carries on with the other four

## What stops a platform

| reason | meaning |
| --- | --- |
| `CAPTCHA` | a person must clear it. Nothing else is done on that platform |
| `SESSION_EXPIRED` | the cookie is no longer signed in. Refresh the secret below |
| `COOKIE_SECRET_MISSING` / `COOKIE_SECRET_EMPTY` | the secret is absent or holds no cookies |
| `CONSENT_BOXES` | fewer than two consent boxes could be ticked, so Submit stays dead |
| `URL_NOT_SHOWN` | the upload was accepted but no address appeared. The run says so and does not guess |
| `SUBMITTED_UNCONFIRMED` | Submit was pressed and the page then failed. It is not pressed twice, because that makes a second video |

## Known platform limits

A known platform limit is a skip row, not a failure. It does not redden the run,
writes no ledger row and claims no link. YouTube's `uploadLimitExceeded` is the
channel's daily upload limit; official help says it clears by waiting 24 hours.
The publisher does not retry YouTube in a loop. It records the next allowed time
in `loop/youtube-upload-limit.json`, skips YouTube with a `PLATFORM_LIMIT` row
until that time, and only then tries again.

## The rules the command keeps

- a published video is never deleted, replaced or re-uploaded
- `loop/ledger.json` holds the sha256 of every file and every platform that has
  it. The hash is checked before each upload, so the same bytes never go twice
- a fix goes only into the next videos
- the Long must be 8 minutes or more. Under that, the Long is skipped and the
  report says `LONG_UNDER_8_MIN`. The flag `--allow-long-under-8` exists for the
  handover episode only
- no spend, no paid API. The browser is Chromium from the runner; YouTube uses
  the OAuth secrets already in the repository
- every clip and creator is named in the description, with its licence

## When a session expires: refresh one cookie secret

1. Open the platform in your own browser and sign in as the account the channel uses.
2. Export the cookies as JSON: any cookie export extension that writes the
   Playwright shape works — `name`, `value`, `domain`, `path`, `expires`,
   `httpOnly`, `secure`, `sameSite`.
3. In the repository: Settings → Secrets and variables → Actions → the secret
   name below → Update.
4. Nothing else. The next run loads it and is signed in.

| platform | secret |
| --- | --- |
| Rumble | `RUMBLE_COOKIES` |
| Dailymotion | `DAILYMOTION_COOKIES` |
| TikTok | `TIKTOK_COOKIES` |
| Odysee | `ODYSEE_COOKIES` |

YouTube does not use cookies here. If it refuses with `YOUTUBE_TOKEN_REJECTED`,
the refresh token was revoked: make a new one and update `YOUTUBE_REFRESH_TOKEN`.

## Where the run lives

`.github/workflows/engine.yml` makes the episode and then calls the broadcast,
twice a day, at 06:00 and 18:00 UTC, and each run waits its own random 0-50
minutes, so the upload times move. `.github/workflows/broadcast.yml` is the same
command by hand, for one episode or a second try.

A run needs no person: a captcha on one platform costs that platform, not the
episode.

# Ten links per episode: current state

Evidence time: 2026-12-15 11:50 UTC. Episode in focus: `clip-2026-12-15-path-of-exile-2-r2`.

Sources: `loop/ledger.json` (updatedAt `2026-12-15T11:44:23.443Z`), the run reports in
`loop/reports/`, `loop/youtube-upload-limit.json`, and the Rumble walk files in
`loop/shots/`. Every line below comes from those files. Nothing is guessed.

| Platform | Kind | Current state | Proof |
| --- | --- | --- | --- |
| YouTube | Short | Blocked by the YouTube daily upload limit (`uploadLimitExceeded`): hit 2026-12-15 03:53:57 UTC; official help says wait 24 hours, so next attempt is allowed 2026-12-16 03:53:57 UTC (04:53:57 Berlin). | Report `clip-2026-12-15-hollow-knight-silksong-2026-12-15T03-53-57-923Z.json` has `uploadLimitExceeded` for YouTube Short and Long. No YouTube row for r2 in the ledger. The known-limit skip is recorded in `loop/youtube-upload-limit.json` until that time. |
| YouTube | Long | Same YouTube daily upload limit: blocked until 2026-12-16 03:53:57 UTC (04:53:57 Berlin). | Same report and limit state; no YouTube Long row for r2 in the ledger. |
| Rumble | Short | Live: `https://rumble.com/v7jydm4-path-of-exile-2-the-32-clips-everyone-watched-today-shorts.html` (title `Path of Exile 2 - the 32 clips everyone watched today #Shorts`). | Ledger row at `2026-12-15T11:44:23.442Z`; report `clip-2026-12-15-path-of-exile-2-r2-2026-12-15T11-44-23-444Z.json`; walk `loop/shots/rumble-walk-clip-2026-12-15-path-of-exile-2-r2-2026-12-15T11-44-23-362Z.json` records public readback with channel `coderedengine`. |
| Rumble | Long | Code-ready: the Short-only block is removed and the Long uses the same Studio path; no Rumble Long upload exists in the ledger or reports yet. | Adapter change in `loop/browser/rumble.mjs`; ledger has only a Rumble Short row for r2. First proof needs the dispatch `episode=stream/episodes/clip-2026-12-15-path-of-exile-2-r2`, `platforms=rumble`, `kinds=long`. |
| Dailymotion | Short | Blocked by the Dailymotion daily upload limit (`upload_limit_exceeded`, one file per 24 hours): last published video `xc5f7d2` at 2026-12-14 20:50:02 UTC, so next upload is allowed 2026-12-15 20:50:02 UTC (21:50:02 Berlin). | Report `dailymotion-daily-upload-limit.md` plus the 07:31 UTC report; public API showed only `xc5f7d2`; the ledger has zero Dailymotion rows. The Short is the first file chosen after reset. |
| Dailymotion | Long | Blocked by the same daily upload limit until 2026-12-15 20:50:02 UTC (21:50:02 Berlin), and then by the one-file-per-day rule: the Short is chosen first, so the Long waits for a later 24-hour window. | Same report and priority rule; the ledger has zero Dailymotion rows. |
| TikTok | Short | Submitted and read back with a URL, but the report state is `in_review` (not proven live yet): `https://www.tiktok.com/@coderedengine/video/7719476223885233430`. | Ledger row at `2026-12-15T10:30:40.899Z`; report `clip-2026-12-15-path-of-exile-2-r2-2026-12-15T10-35-25-241Z.json` says `state: in_review` and "account still shows it in review". Missing: TikTok review completion. No platform limit or Master-only step is recorded. |
| TikTok | Long | Submitted and read back with a URL, but the report state is `in_review` (not proven live yet): `https://www.tiktok.com/@coderedengine/video/7719477455106362646`. | Ledger row at `2026-12-15T10:35:25.240Z`; same report says `state: in_review`. Missing: TikTok review completion. No platform limit or Master-only step is recorded. |
| Odysee | Short | Live: `https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-r2-short:73d0a70c660f396b92eb7edf7a96ef9c91efb18e`. | Ledger corrected row at `2026-12-15T10:45:00.000Z`: claim was already live, found by lighthouse search, corrected after run 49518130686; no re-upload. |
| Odysee | Long | Live: `https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-r2-long:65f832afc19c81b1e1f155f181d77c6fd47bb374`. | Ledger corrected row at `2026-12-15T10:31:57.720Z`: corrected from the Short claim URL to the real Long claim id; video was already live, no re-upload. |

## What is still missing for ten links

- Rumble Long: code-ready, not uploaded yet. One dispatch with `platforms=rumble`, `kinds=long` is the next proof.
- YouTube Short and Long: blocked by the daily upload limit until 2026-12-16 03:53:57 UTC (04:53:57 Berlin). The run must skip with a known-limit row until then and make no retry loop.
- Dailymotion Short: blocked until 2026-12-15 20:50:02 UTC (21:50:02 Berlin). After reset it is the one file for that day.
- Dailymotion Long: blocked behind the Short by the one-file-per-day rule, so it cannot be the same day's file; it needs a later 24-hour window after a Short upload.
- TikTok Short and Long: links are recorded and read back, but both are still `in_review`; they are not proven public yet.
- Odysee Short and Long: no link is missing for r2; both claims are in the ledger and were found live.

## Only Master can do

- YouTube custom thumbnails are refused with `YOUTUBE_THUMBNAIL_403` ("The authenticated user doesn't have permissions to upload and set custom video thumbnails"); the channel needs verification. This does not block the video links.
- YouTube higher future daily limits need owner verification (phone first, then channel history or identity). Official help says the current daily-limit hold clears by waiting 24 hours; verification is not required to clear this hold.
- No other Master-only action is recorded as blocking any of the ten video links.

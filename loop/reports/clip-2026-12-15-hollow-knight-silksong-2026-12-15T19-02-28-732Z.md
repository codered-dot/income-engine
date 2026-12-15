# Broadcast clip-2026-12-15-hollow-knight-silksong

- at: 2026-12-15T19:02:28.714Z
- dry run: true
- links: 0

| platform | kind | state | url |
| --- | --- | --- | --- |
| youtube | short | YOUTUBE_DAILY_UPLOAD_LIMIT | YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin). |
| youtube | long | YOUTUBE_DAILY_UPLOAD_LIMIT | YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin). |
| rumble | short | DRY_RUN | DRY_RUN |
| rumble | long | DRY_RUN | DRY_RUN |
| dailymotion | short | DRY_RUN | DRY_RUN |
| dailymotion | long | DAILYMOTION_ONE_FILE_PER_DAY | Dailymotion takes ONE file per day; the first file is the Short; short clip-2026-12-15-hollow-knight-silksong-short.mp4 is the priority file for this run, so long clip-2026-12-15-hollow-knight-silksong-long.mp4 waits for the next 24-hour wi |
| tiktok | short | ALREADY_PUBLISHED | https://www.tiktok.com/@coderedengine/video/7719406492650130710 |
| tiktok | long | DRY_RUN | DRY_RUN |
| odysee | short | ALREADY_PUBLISHED | https://odysee.com/@coderedengine:9/clip-2026-12-15-path-of-exile-2-long:9 |
| odysee | long | ALREADY_PUBLISHED | https://odysee.com/@coderedengine:9/clip-2026-12-15-hollow-knight-silksong-short:d?view=shorts |

## Known platform limits (not failures)

### youtube short: YOUTUBE_DAILY_UPLOAD_LIMIT

- detail: YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin).
- next action: retry after 2026-12-16T03:53:57.923Z
- platform said: YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin).
- source: loop/upload-queue.json
- next allowed: 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin)

### youtube long: YOUTUBE_DAILY_UPLOAD_LIMIT

- detail: YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin).
- next action: retry after 2026-12-16T03:53:57.923Z
- platform said: YouTube daily upload limit is active until 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin).
- source: loop/upload-queue.json
- next allowed: 2026-12-16T03:53:57.923Z (2026-12-16 04:53:57 CET Berlin)

### dailymotion long: DAILYMOTION_ONE_FILE_PER_DAY

- detail: Dailymotion takes ONE file per day; the first file is the Short; short clip-2026-12-15-hollow-knight-silksong-short.mp4 is the priority file for this run, so long clip-2026-12-15-hollow-knight-silksong-long.mp4 waits for the next 24-hour window and was not attempted. No link is claimed.
- next action: next run after the chosen file's 24-hour window; the loop alternates Short and Long
- platform said: Dailymotion takes ONE file per day; the first file is the Short; short clip-2026-12-15-hollow-knight-silksong-short.mp4 is the priority file for this run, so long clip-2026-12-15-hollow-knight-silksong-long.mp4 waits for the next 24-hour window and was not attempted. No link is claimed.
- source: publisher alternation rule
- priority file: {"kind":"short","name":"clip-2026-12-15-hollow-knight-silksong-short.mp4","sha256":"72328867a11a3bb0cdfd4611f68befac5bea1a5d3877d4a37bc736a756532999"}


- warning: THUMBNAILS_GENERATED short: thumbs/auto-short-1080x1920.jpg 1080x1920 meanLuma=56.4469 yHigh=117 frameAt=18.22s; long: thumbs/auto-long-1280x720.jpg 1280x720 meanLuma=50.3308 yHigh=178 frameAt=302.24s
- warning: YOUTUBE_THUMBNAIL_403 active until 2026-12-16T00:42:00.000Z (2026-12-16 01:42:00 CET Berlin): custom thumbnails are not attempted until then; the bright first frame is used meanwhile. Verification review.
- warning: YOUTUBE_DAILY_UPLOAD_LIMIT active until 2026-12-16 04:53:57 CET Berlin (2026-12-16T03:53:57.923Z UTC): YouTube files are skipped without an API call until then.
- warning: DAILYMOTION_ALTERNATION the first file is the Short

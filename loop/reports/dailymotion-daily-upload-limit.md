# Dailymotion daily upload allowance: reset time and failed attempts

Checked: 2026-12-15 (UTC). Account: `x6vvqeu` (coderedengine). Plan behavior seen on this account: one upload per 24 hours.

## Answer in short

- **Reset hour in Berlin time:** Dailymotion publishes no fixed clock reset and no timezone. Its help center says the allowance is **per 24 hours**, and "You can upload more content in 24 hours" / "Réessayez dans 24 heures". The last successful upload on this account was **Cheetah vs Leopard: the spots and the tear marks** (`xc5f7d2`). Its public `created_time` is `1797281402` = **2026-12-14 20:50:02 UTC = 2026-12-14 21:50:02 Berlin (CET)**. On the official 24-hour rule, the next allowance opens **2026-12-15 at 21:50 Berlin time (20:50 UTC)**. This is 24 hours after that upload, not a fixed midnight reset. Dailymotion does not expose a reset timestamp; if its timer starts at upload start rather than at `created_time`, the opening could be slightly earlier.
- **Does a failed upload burn the quota?** No Dailymotion page found says that a failed upload counts. The observed account evidence does not show it either: both blocked runs on 2026-12-15 happened **inside** the 24-hour window that began with Cheetah's upload on 2026-12-14 at 21:50 Berlin. The 06:47 UTC run was 9 h 57 min after `created_time`; the 07:27 UTC run was 10 h 37 min after it. The allowance was already spent by Cheetah before those attempts. This file does not claim that failed attempts cost quota; the next successful upload after 21:50 Berlin is the practical test.

## Evidence read

### 1. Official Dailymotion Help Center: Upload policies & technical specifications

Page: https://faq.dailymotion.com/hc/en-us/articles/115009030568-Upload-policies-technical-specifications
Updated on the page: December 13, 2026 02:52.

Exact text read:

> **Upload Volume** | 15 videos uploaded per 24 hours | 96 videos uploaded per 24 hours (default) ...
>
> If you reach one of these limits, your upload privileges may be suspended for 24 hours and an error message will be displayed on your upload interface.

The page says "per 24 hours" and "suspended for 24 hours". It does not name a clock hour, midnight, UTC, or Berlin/CET.

### 2. Official Dailymotion Help Center: Upload videos from your Dailymotion Studio

Page: https://faq.dailymotion.com/hc/en-us/articles/115009030368-Upload-videos-from-your-Dailymotion-Studio
Updated on the page: November 22, 2026 20:33.

Exact text read:

> ### You have reached your upload file limit for the day
>
> You have reached the daily upload limits (see _Upload volume_) allocated to your Dailymotion account.
>
> You can upload more content in 24 hours.

French version of the same article (https://faq.dailymotion.com/hc/fr/articles/115009030368-Uploader-des-vid%C3%A9os-depuis-le-Dailymotion-Studio) says:

> ### Vous avez atteint le nombre maximum de fichiers autorisés pour aujourd'hui
>
> Vous avez atteint vos limites d'upload journalières (voir _Limite d'upload_).
>
> Réessayez dans 24 heures.

Again: 24 hours, no fixed clock hour or timezone. The page does not say whether a failed upload counts.

### 3. Official Dailymotion developer docs: Rate limiting

Page: https://developers.dailymotion.com/reference/rate-limiting
Updated on the page: 2026-12-01.

Exact text read:

> **Per 24 hours** | Up to 15 videos / 10 hours total | Up to 96 videos* / unlimited duration

It also says "Per 24 hours", with no reset hour or timezone.

### 4. This account's last published video, from the public Dailymotion API

Request: `https://api.dailymotion.com/user/x6vvqeu/videos?fields=id,title,created_time,duration&limit=20&sort=recent`

Response read on 2026-12-15:

```json
{"page":1,"limit":20,"explicit":false,"total":1,"has_more":false,"list":[{"id":"xc5f7d2","title":"Cheetah vs Leopard: the spots and the tear marks","created_time":1797281402,"duration":37}]}
```

Conversion:

- `created_time` 1797281402 = 2026-12-14 20:50:02 UTC
- Berlin on that date is CET (UTC+1) = 2026-12-14 21:50:02 Berlin
- 24 hours later = 2026-12-15 20:50:02 UTC = 2026-12-15 21:50:02 Berlin

### 5. This run's own Dailymotion error and network answer

Source report: `loop/reports/clip-2026-12-15-counter-strike-2026-12-15T07-31-44-979Z.json` (run `49487940272`, Dailymotion row).

"See details" text read inside the run session:

> You have reached your upload file limit for the day clip-2026-12-15-counter-strike-short Check your plan limits

Failed upload call seen by the network watcher:

```text
POST https://api.dailymotion.com/v1/rest/user/x6vvqeu/videos?fields=id,title,embed_html,... -> 403
body: {"error":{"more_info":"https://developer.dailymotion.com/api#error-codes","code":403,"message":"You reached your upload rate limit, please slow down.","type":"access_forbidden","error_data":{"reason":"upload_limit_exceeded"}}}
```

Run times: the 06:47 UTC run (`49482030872`) and the 07:27 UTC run (`49487940272`) both failed with the upload limit while Cheetah was still inside its 24-hour window (9 h 57 min and 10 h 37 min after Cheetah's `created_time`). The publisher now treats this answer as a known platform limit, skips cleanly, and does not write any ledger row.

## Publisher rule applied

- Dailymotion takes **one file per day, Short first**. If the Short is eligible it is the chosen file and the Long is skipped for a later day. If the Short is already published, the Long becomes the chosen file, subject to the same 24-hour guard.
- A Dailymotion quota answer (`upload_limit_exceeded` / "You have reached your upload file limit for the day") or a local ledger upload within 24 hours becomes a `PLATFORM_LIMIT` skip. It is not a failure, it does not redden the run, and it writes no link or ledger row.

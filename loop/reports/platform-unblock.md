# Platform unblock check: YouTube daily upload limit and Rumble Studio upload path

Checked: 2026-12-15, 10:50–11:05 UTC. No upload was sent, no file was attached to an upload form, no submit/publish button was pressed, no money was spent, no new account was made, and no verification was purchased. All checks were read-only.

## Answer in one line each

- **YouTube:** `clears_by_waiting` — the official daily upload limit text says to try again in 24 hours; there is a free higher-limit path (phone verification first, then channel history or ID/video verification for advanced features), but official help does not say verification lifts a hold already in place.
- **Rumble:** `needs_free_step` — use Studio home → **Create** → **Upload Video** → **Select File**; this opens the real uploader in a modal on `https://studio.rumble.com/home`. No wait and no owner setting were needed in the browser walk; the platform rule is phone account verification if the account is not already verified.

---

## 1. YouTube — `uploadLimitExceeded`

### What triggers it

Official YouTube Data API error table for `videos.insert`:

Page: https://developers.google.com/youtube/data/reference/rest/v3/errors
Read: 2026-12-15 (UTC). Section: `videos.insert` errors.

Exact text:

> badRequest (400) — `uploadLimitExceeded` — "The channel's daily video upload limit has been reached. This is a YouTube platform restriction and is entirely separate from your Google Cloud project's API quota."

Our last attempt's own response, in `loop/reports/clip-2026-12-15-hollow-knight-silksong-2026-12-15T03-53-57-923Z.json` (2026-12-15T03:53:57.923Z):

> YOUTUBE_INIT_400: {
>   "error": {
>     "code": 400,
>     "message": "The user has exceeded the number of videos they may upload.",
>     "errors": [
>       {
>         "message": "The user has exceeded the number of videos they may upload.",
>         "domain": "youtube.video",
>         "reason": "uploadLimitExceeded"
>       }
>     ]
>   }
> }

So the error is the channel's **daily video upload limit**, not the Google Cloud API quota and not a ban.

### The rule, in YouTube's own words

Page: https://support.google.com/youtube/answer/10383400?hl=en ("Common uploading errors")
Read: 2026-12-15 (UTC).

Exact text:

> "Daily upload limit reached. You can upload more videos in 24 hours."

> "To ensure safety at YouTube, we limit how many videos a channel can upload in a 24-hour period across desktop, mobile, and YouTube API. Limits may vary by country/region or channel history. Copyright strikes may impact channel history eligibility. Community Guidelines strikes will affect how much you can upload."

> "If you get an error saying "Daily Upload limit reached" when trying to upload a video on YouTube, try again in 24 hours."

Page: https://support.google.com/youtube/answer/57407?co=GENIE.Platform%3DDesktop&hl=en ("Upload YouTube videos")
Read: 2026-12-15 (UTC).

Exact text:

> "How many videos you can upload per day"
>
> "There's a limit to how many videos a channel can upload each day across desktop, mobile, and YouTube API. To increase your daily limit, visit this article."

"this article" links to `https://support.google.com/youtube/answer/9890437`.

### Does it clear by itself, or only after verification?

The official help says the daily limit error clears by waiting: **"try again in 24 hours"** / **"You can upload more videos in 24 hours."** The official pages do not say that account verification is required to make the current hold go away. They describe verification as the way to unlock more features and higher limits.

Page: https://support.google.com/youtube/answer/9890437?hl=en ("Learn about feature access for YouTube Creators")
Read: 2026-12-15 (UTC).

Exact text:

> "Standard features: Creating a channel gets you these features immediately as long as you have no active Community Guidelines strikes. Use these features to begin growing your audience and developing your channel. Intermediate features: If you want a wider set of tools to continue growing your audience, you can choose to access intermediate features. To do so, you must verify your phone number. Advanced features: If you're an active YouTube creator who's already established sufficient channel history, you'll likely automatically qualify for advanced features. Keep in mind: If you want to unlock advanced features right away, you can verify your identity using a valid ID or video."

The feature table on that page has these columns: **Features | No verification | Verification via phone number | Verification via channel history OR identity**. The first row reads:

> **Standard → Upload videos and Shorts:** No verification = **"Limited daily limit"**; Verification via phone number = *(blank cell)*; Verification via channel history OR identity = **"Higher daily limit"**.

The daily-limits section reads:

> "Daily limits There's a limit to how many times you can use certain features each day. You can see which ones in the table above—they're labeled as having a "limited daily limit" or a "higher daily limit.” If you hit a limit: Intermediate access: You might be able to verify your identity to upgrade to advanced access, which usually has higher limits. If you already have advanced feature access: You'll need to wait 24 hours before using that feature again."

So for this channel's **current** `uploadLimitExceeded`: wait 24 hours. For a **higher future** upload limit: phone verification alone is not the row that shows "Higher daily limit"; the higher-limit row is **verification via channel history OR identity** (advanced features), with phone verification as the first step.

### Free verification steps that exist

Page: https://support.google.com/youtube/answer/9891124?hl=en ("Get access to intermediate and advanced features")
Read: 2026-12-15 (UTC).

Exact text:

> "Only primary channel owners can verify their identity to get access to additional features."

> "Access intermediate features Complete phone verification If you complete phone verification, you'll get access to intermediate features. From here, you can learn how to access advanced features. On a computer, sign in to YouTube Studio. Click Settings. Click Channel. Click Feature eligibility. Intermediate features. VERIFY PHONE NUMBER. You’ll be asked to enter a phone number. We’ll send a verification code by text or voice call to that phone number."

> "Access advanced features Advanced features include, for example, pinned comments and higher daily upload limits. Creators can get access to advanced features by: Completing phone verification. Building sufficient channel history or verifying identity using a valid ID or video. Note: ID and video verification isn't available to all creators."

> "To verify your phone number: On a computer, sign in to YouTube Studio. Click Settings. Click Channel. Click Feature eligibility. Intermediate features. VERIFY PHONE NUMBER. Enter a phone number. We’ll send a verification code by text or phone call to that number."

The page then gives the two advanced paths:

1. **Channel history** — "After completing the phone verification step, next you can choose to either build sufficient channel history or complete verification using ID or video." "Keep in mind: Most active channels already have enough channel history to unlock advanced features."
2. **ID verification** — Studio → Settings → Channel → Feature eligibility → Advanced features → ACCESS FEATURES → Use your ID → Get email → follow the link or QR code on a phone → take a picture of the ID. "Once submitted, we'll review your ID. This usually takes 24 hours."
3. **Video verification** — same Studio area → Use video verification → follow the link/QR code on a phone → record the requested action. "When your verification video is done uploading, we'll review your video. Review usually takes 24 hours."

Page: https://support.google.com/youtube/answer/171664?hl=en ("Verify your YouTube account")
Read: 2026-12-15 (UTC).

Exact text:

> "To verify your channel, you’ll be asked to enter a phone number. We’ll send a verification code by text or voice call to that phone number. Once you've verified your account, you can: Upload videos longer than 15 minutes. Add custom thumbnails. Live stream. Appeal copyright claims. To access advanced features, you must first complete phone verification. Then, you can choose to build up sufficient channel history or verification using ID or video."

> "We also make sure the phone number is linked to no more than 2 channels per year."

> "To help prevent abuse, a phone number can only be associated with 2 channels per year."

What is free: phone verification, building channel history, ID verification, and video verification are all described on YouTube Help with no fee. ID/video verification needs a valid ID or video and is **not available to all creators**. Phone verification appears to be restricted to the primary channel owner ("Only primary channel owners can verify their identity"). The free step that raises the upload limit is **advanced features**: phone verification **then** channel history or ID/video verification, via YouTube Studio → Settings → Channel → Feature eligibility (advanced section). The help page for the step is https://support.google.com/youtube/answer/9891124?hl=en. The phone step itself is also described at https://support.google.com/youtube/answer/171664?hl=en.

### Can a brand-new channel upload Shorts or videos while the limit holds?

- **Before the daily limit is reached:** Yes. Official help says standard features start immediately when a channel is created, as long as there are no active Community Guidelines strikes, and the table lists **Upload videos and Shorts** under Standard with **"Limited daily limit"** even with **no verification**. Phone verification is not required just to have the standard upload capability.
- **While `uploadLimitExceeded` holds:** No. Official help says "You can upload more videos in 24 hours" and "try again in 24 hours." This covers videos and Shorts because the limit is described as how many videos a channel can upload across desktop, mobile, and the YouTube API.
- YouTube does not publish the number behind "Limited daily limit" on this page, so the exact count cannot be read from the official text. Our channel hit the limit after its run of uploads on 2026-12-14/15; the same page says limits vary by channel history and strikes.

### YouTube verdict

`YouTube: clears_by_waiting` — wait 24 hours for the daily limit to reset. Optional free higher-limit path: primary channel owner completes phone verification first, then channel history or ID/video verification for advanced features; the exact page is https://support.google.com/youtube/answer/9891124?hl=en. Official help does not promise that verification clears a hold already active.

---

## 2. Rumble — real Studio upload path

### Official Rumble rule and pages

Page: https://rumble.support/help/upload-and-edit-content ("Upload and Edit Content with Rumble Studio", last updated 28 Jul 2026)
Read: 2026-12-15 (UTC).

Exact text:

> "Rumble Studio now lets you upload both videos and short-form content directly, so you never have to leave the platform. You can upload your content, publish it, and manage everything in one place."

> "Step 1: Start a New Upload"
>
> "Go to Studio and click Create to begin uploading your content."

> "Step 2: Add Video Details"
>
> "Upload your video file, enter a title and description, select the video author or destination, choose a category, pick a thumbnail, and add relevant tags."

Page: https://rumble.support/help/account-verification ("Account Verification", last updated 02 Oct 2024)
Read: 2026-12-15 (UTC).

Exact text:

> "Account verification is needed to: Upload videos and use livestreaming; Make money and cash out your earnings; Leave comments on videos; Vote for videos and comments"

> "To verify your account using your phone:"
>
> "1) Using Rumble on your browser, go to https://rumble.com/account/verification"
>
> "2) Provide either a mobile phone number to verify your account using an SMS message, or verify your account with a phone call to your mobile phone or landline."
>
> "*Only one account at a time can be verified using the same phone number."

No Rumble help page found in this check says a **verified email** is required to upload. The requirement Rumble names is **account verification by phone**.

### What was actually tried in Studio

Saved `RUMBLE_COOKIES` were used by the read-only `rumble-scan` workflow run: run `49524413683`, job `152472134336`, commit `91a9218fb065149a0e575cfa6f9fa6802f4644f1`, completed 2026-12-15T11:01:46Z. Script: `loop/rumble-scan.mjs`. Recorded evidence: `loop/shots/rumble-studio-scan.json`. No file was attached, no submit/publish control was pressed, and `fileChooserEvents` stayed `0`.

1. **Studio home** at 2026-12-15T11:01:10.567Z
   - Opened `https://studio.rumble.com/`; landed on `https://studio.rumble.com/home`; title `Rumble Studio`.
   - Signed in as `@coderedengine` (account button aria-label: `Open account menu, signed in as @coderedengine`).
   - Visible controls: **`Create`** (aria-label `Create`), **`Go live`**, **`Upload video`** (two visible buttons: header and card), **`Premiere`**.
   - `fileInputs: []`; `dialogs: []`. This is why `studio.rumble.com/home` shows no file input.

2. **Dashboard `Upload video` button — dead end** at 2026-12-15T11:01:18.401Z
   - Clicked the first visible dashboard **`Upload video`** button (`count: 2`, clicked index 0).
   - After 7 seconds the URL was still `https://studio.rumble.com/home`; the page was still the dashboard; `fileInputs: []`; `dialogs: []`; `fileChooserEvents: 0`. No uploader opened.
   - Earlier run at 02:23 UTC (recorded in the workspace report `loop/reports/test-episode-2026-12-15T02-23-07-041Z.json`) saw the same click change the address to `https://studio.rumble.com/home/upload?ref=rumble`, but the DOM remained the dashboard with no file input (`fields: []`).
   - Directly opening `https://studio.rumble.com/home/upload?ref=rumble` signed in at 2026-12-15T11:01:46.388Z kept that URL but rendered only the dashboard: `fileInputs: []`, `dialogs: []`, no `Select File`, no uploader. When signed out, `https://studio.rumble.com/home/upload` redirects to `https://studio.rumble.com/signin?redirect_uri=/home/upload` with the page title `Rumble Studio` and the control text `Continue with Rumble Studio` (plain HTTP check, 2026-12-15 ~11:02 UTC).
   - **Failure page state:** URL is `/home` or `/home/upload?ref=rumble`, but the page is the normal Studio dashboard with no upload dialog and no file input; no error text appears. The run recorded `httpFailures: []`; the only console errors were CORS errors for `https://rumble.com/service.php?name=user.uploads_push_notifications_info`, unrelated to opening the uploader.

3. **Create menu — the real entry point** at 2026-12-15T11:01:30.236Z
   - Clicked the top-bar **`Create`** button; URL stayed `https://studio.rumble.com/home`.
   - Six visible `menuitem` rows appeared:
     - **`Upload Video`** — `"Upload your video directly to Rumble"`
     - `Canvas Stream` — `"Go live directly from your browser with an improved streaming experience."` (badge `New`)
     - `Direct RTMP` — `"Go live directly from OBS and other streaming software"`
     - `Premiere Video` — `"Upload a video and schedule it as a live stream"`
     - `Canvas Stream Legacy` — `"Access your existing templates and media files. This version will be phased out soon."`
     - `Scheduled Canvas Stream Legacy` — `"Schedule a Canvas stream for a later date (not Direct RTMP)"`

4. **Uploader opens** at 2026-12-15T11:01:37.366Z
   - Clicked the `Upload Video` menuitem (`clicked: true`, one match).
   - URL stayed **`https://studio.rumble.com/home`**; the uploader is an in-page modal/overlay, not the `/home/upload` URL.
   - Visible uploader text observed:
     > "Upload Video Drag and drop video files to upload Maximum file size: 15 GB Select File Videos 3 minutes or less with a vertical aspect ratio will automatically be created as a Rumble Short"
   - Visible controls: **`Select File`**, plus **`Close upload modal`**.
   - Visible file inputs:
     - `input[type=file]` with `accept="video/*"`, id `ci-rumble-video-upload-_r_7_`, aria-label `"Choose video file to upload"` (visible: true)
     - `input[type=file]` with `accept="image/*"` (visible: true; thumbnail/cover image input)
   - The **`Select File`** button is the control paired with the `video/*` file input; drag-and-drop onto the modal is the other way in. `fileChooserEvents` remained `0` because I did not click `Select File` or choose a file. No verification prompt appeared in this uploader.
   - The earlier legacy page `https://rumble.com/upload.php` is a separate old form and was not needed for this Studio path.

### Account setting / owner-only step

- Rumble's official rule requires **account verification**, and its documented method is by **phone** at https://rumble.com/account/verification (SMS or phone call; only one account at a time per phone number). No verified-email requirement is listed.
- On this signed-in account the uploader modal opened with a visible `video/*` file input and no verification prompt. The handoff note `loop/RUMBLE.md` also records a prior Rumble Short on this account (`https://rumble.com/shorts/v7jx2v0`), so phone verification appears to already be in place.
- If that account setting were missing, the setting to change is **Account Verification (phone)** at `https://rumble.com/account/verification`. Only the account owner can complete phone verification; the browser walk did not test the final submit gate because no upload was sent.

### Rumble verdict

`Rumble: needs_free_step` — on `https://studio.rumble.com/home` click **Create** → **Upload Video** → **Select File** (or drop the file in the modal); this is the real uploader, with no wait and no owner setting needed on the evidence seen. If phone verification is missing, the owner-only setting is Account Verification at `https://rumble.com/account/verification`.

---

## Rule compliance

- No upload was sent, no file was selected or attached, and no publish/submit control was pressed.
- No spend, no new account, no purchase of verification, no botting, no bypass, no third-party upload tool, and no terms violation.
- Only official platform help pages and the saved signed-in Studio session were read; no personal data, cookies, emails, phone numbers, or tokens are included in this report.
- Content rules unchanged: legal only, licence-clear footage, 1080p, CodeRed identity, never Master's real name, MAX.

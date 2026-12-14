# Rumble handoff

Rumble takes no upload from a runner and issues no token to us. The browser is
the only path. This page is the order of the form, so a later run repeats the
upload with no decision to make.

The gate writes the pack when a Short passes:

    rumble/<episode-id>.json        every field the form asks for
    rumble/<episode-id>-cover.jpg   the cover, from the run's own picture

The Short's own MP4 sits in the run artifact `rumble-<run id>`, with the same
two files. Download that artifact first.

## Before the form

1. Sign in as `coderedengine`.
2. Check the account is phone-verified. Without that, the account cannot upload.
3. Open <https://rumble.com/upload.php>.
4. A Short is 180 seconds or less and vertical or square. Our Short is
   1080x1920, so it lands in Shorts.

## The form, in order

| # | Field | What to put there |
|---|-------|-------------------|
| 1 | File | `<episode-id>.mp4` from the artifact |
| 2 | Title | `title` from the pack. It is already under 100 characters. |
| 3 | Description | `description` from the pack. It holds the clip credits, the licence names, the clip links and the source page link. |
| 4 | Primary category | `primaryCategory` |
| 5 | Secondary category | `secondaryCategory` |
| 6 | Tags | `tags`, comma separated, ten at most. The form may take fewer: drop from the end. |
| 7 | Thumbnail | `<episode-id>-cover.jpg`, or pick the frame the form shows nearest 32% into the video |
| 8 | Visibility | Public |
| 9 | Licensing | **Rumble Only (non-exclusive, similar to YouTube)**. Never an exclusive option. |
| 10 | Consent, both boxes | `You have not signed an exclusive agreement with any other party` and `Accept the Rumble terms`. The input name is `crights` for both. |
| 11 | Upload | The button stays dead until both boxes in step 10 are ticked. |

The label in steps 4 and 5 changes with Rumble's list. When a label is not in
the dropdown, use the first name in `categoryAlternates` for that slot. Write
the label you used back into the pack, so the next run repeats it.

## After the upload

Wait for processing, then copy the public URL and record it:

    node loop/rumble-record.mjs --pack rumble/<episode-id>.json \
      --url https://rumble.com/shorts/xxxx

That writes the hash, the title, the query and the URL into `loop/ledger.json`
and `loop/publish-log.jsonl`, the same files every other platform writes to.
The next run then refuses the same file for Rumble: no duplicate upload.

## Never

- Never choose an exclusive licence. The same Short stays on YouTube.
- Never delete, replace or re-upload a published video, on Rumble or anywhere.
  The cheetah-vs-leopard Short is on two platforms, and both stay:
  <https://rumble.com/shorts/v7jx2v0>.
- Never re-cut or re-render a video to fit a form. The pack fits the form.
- Never upload a Long. The Long renders, is kept as an artifact, and is not
  published.
- No spend, no paid account, no botting, no third-party upload tool.

## When the submit button stays dead

Both `crights` boxes must be ticked, and the licence must be chosen. A dead
button after that means the account is not phone-verified, the file is not
MP4, or the title is over 100 characters.

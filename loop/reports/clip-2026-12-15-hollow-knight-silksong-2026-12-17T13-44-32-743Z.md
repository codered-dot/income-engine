# Broadcast clip-2026-12-15-hollow-knight-silksong

- at: 2026-12-17T13:44:32.743Z
- dry run: false
- links: 2

| platform | kind | state | url |
| --- | --- | --- | --- |
| youtube | short | public | https://www.youtube.com/watch?v=wNuytXftKgQ |
| youtube | short | THUMBNAIL_PERMISSION_DENIED | custom thumbnail was not verified: Request had insufficient authentication scopes.; the video is uploaded and public; no retry while the permission is missing; required scope https://www.googleapis.com/auth/youtube.readonly |
| youtube | long | public | https://www.youtube.com/watch?v=gZQ3fMFWiLc |
| youtube | long | THUMBNAIL_PERMISSION_DENIED | custom thumbnail was not verified: Request had insufficient authentication scopes.; the video is uploaded and public; no retry while the permission is missing; required scope https://www.googleapis.com/auth/youtube.readonly |

## Refused: what the page said

### youtube short: THUMBNAIL_PERMISSION_DENIED

- said: custom thumbnail was not verified: Request had insufficient authentication scopes.; the video is uploaded and public; no retry while the permission is missing; required scope https://www.googleapis.com/auth/youtube.readonly
- next action: grant https://www.googleapis.com/auth/youtube.readonly, then retry the custom thumbnail; the bright first frame covers the video meanwhile

### youtube long: THUMBNAIL_PERMISSION_DENIED

- said: custom thumbnail was not verified: Request had insufficient authentication scopes.; the video is uploaded and public; no retry while the permission is missing; required scope https://www.googleapis.com/auth/youtube.readonly
- next action: grant https://www.googleapis.com/auth/youtube.readonly, then retry the custom thumbnail; the bright first frame covers the video meanwhile


- warning: THUMBNAILS_GENERATED short: thumbs/auto-short-1080x1920.jpg 1080x1920 meanLuma=56.4469 yHigh=117 frameAt=18.22s variants=best_score; long: thumbs/auto-long-1920x1080.jpg 1920x1080 meanLuma=61.5004 yHigh=166 frameAt=167.91s variants=best_score,mid_action
- warning: YOUTUBE_THUMBNAIL_UNAVAILABLE: Request had insufficient authentication scopes.. Required scope: https://www.googleapis.com/auth/youtube.readonly. Recorded unavailable, not verified, no retry loop. The video is public; the bright first frame covers it meanwhile.
- warning: YOUTUBE_THUMBNAIL_UNAVAILABLE: Request had insufficient authentication scopes.. Required scope: https://www.googleapis.com/auth/youtube.readonly. Recorded unavailable, not verified, no retry loop. The video is public; the bright first frame covers it meanwhile.

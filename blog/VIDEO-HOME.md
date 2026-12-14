# The video home

Video lives on the blog, not on a platform. The pages are built by the same
export that builds the articles, so there is one builder and one deploy.

## Where the files are

| What | Path in the repo | URL on the site |
| --- | --- | --- |
| Episode transcript | `blog/content/video/<slug>.md` | rendered on the page |
| Web copy, poster, captions | `blog/public/video/<slug>/` | `/blog/video/<slug>/<file>` |
| Episode data (title, date, sources) | `blog/src/video-catalog.js` | - |
| Pages, index and feed | `blog/src/video.js` | `/blog/video/`, `/blog/video/<slug>/`, `/blog/video/feed.xml` |

The export copies no other assets: PDFs and JSON are written as routes. So
`blog/public/video/` is copied as it is into the export root, at `/video/<slug>/`.

## Build one episode

```bash
# 1. web copy, 1200x630 poster and WebVTT from the master (master is not touched)
FFMPEG=/path/to/ffmpeg node formats/make-web.mjs formats/episodes/<slug>

# 2. add the episode to blog/src/video-catalog.js and its transcript to
#    blog/content/video/<slug>.md

# 3. build, export, check
cd blog
node scripts/build-content.mjs
node scripts/export-static.mjs ../public/blog
node scripts/check-static.mjs ../public/blog
```

`build-content.mjs` fails when a transcript or one of the three files is
missing, or when the web copy is over the cap: 20 MB for a cut under 60 s,
24 MB for a longer one. The feed then carries the measured byte count.

## Rules

- The 1080p master stays out of the repo; only the web copy is published.
- Every page names each source clip, its author and its licence URL.
- The episode keeps its own licence line (CC BY-SA 4.0 for the X vs Y series).
- No view counts, no subscriber numbers, no "as seen on". A static site cannot
  see who watched, so the page says so.

# Priority fix checklist — Netlify (public site sample)

Snapshot: 2026-12-16  
Score: 90/100 (Grade A)  
Scope: Middle package (€299, 3 days) — priority fixes from the audit plus a re-check of the changed pages.

The fix list is ordered by points lost, then by check order. Tick each item when the change is live on the public site. Send the changed URLs for the included re-check.

## 1. Machine interfaces are linked (-5 points)

- [ ] **Change:** Link /openapi.json and an RSS or Atom feed from the site if agents or readers should use them.
- [ ] **Where:** public HTML, robots.txt, llms.txt or response headers (as applicable).
- [ ] **Check:** the matching audit check passes on the saved snapshot.
- [ ] **Re-check:** included after the changed page is reachable.

## 2. Basic browser security headers are present (-5 points)

- [ ] **Change:** Send Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy and X-Frame-Options on HTML responses.
- [ ] **Where:** public HTML, robots.txt, llms.txt or response headers (as applicable).
- [ ] **Check:** the matching audit check passes on the saved snapshot.
- [ ] **Re-check:** included after the changed page is reachable.

## Re-check record

- [ ] Changed URLs received: ____________________
- [ ] Fresh snapshot saved and audited: ____________________
- [ ] Before score: 90/100; after score: ________/100
- [ ] Client handover updated with the after score and remaining items.

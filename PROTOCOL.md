# PROTOCOL

## Market rule (hard, set by the owner 2026-12-08)

Work is global. Any market in the world is open: North America, Europe, the UK, Latin America, the Middle East, Africa, South and Southeast Asia, East Asia, Oceania. There is no home market, no first market and no preferred country.

- No country and no region is a priority. The owner is based in Germany; that is a logistics fact, not a market decision.
- Market choice is made per venture, from evidence: where the problem is already paid for, where the buyer is reachable without ad spend, and where a payment rail works. Say why that market, with sources.
- Localise to the buyer: copy in the buyer's own language, price in the buyer's currency, and follow the local rules a checkout needs.
- Never rank markets by the operator's convenience, language or location. Rank only by speed to first payment.

The Iranian / Persian-speaking market stays out of scope unless the owner says otherwise. It is never assumed, never a default and never a test.

## Publish rule (hard, set by the owner 2026-12-14)

The owner has said he will give no further approvals. A publish gate must never wait on a human again.

- An episode publishes itself when three things hold: the licence is complete and clear, the asset sha256 matches the expected value, and the credit block has every clip, every author, every licence and every source link. `loop/gate.mjs` checks all three.
- The upload is public, because that is the platform default the owner set after his review. Unlisted only when he asks for a review copy.
- One upload only. The Shorts cut, or the episode master, never both on one channel.
- Title, description and tags come from `description.txt` word for word. Category, language and "made for kids: no" come from the episode folder.
- Every successful upload writes a hash row to `loop/ledger.json` with platform, video id and time, and is read back through the platform API.
- Attribution is never abridged. A ShareAlike line stays exactly as written.
- Only a missing or unclear licence stops the gate. That is the one case that goes to the human.
- A published video is never deleted, replaced or re-uploaded.

## Engine rules (hard, set by the owner 2026-12-14)

- Clock: a GitHub Actions cron every 20 minutes. In each slot the engine publishes the best item that passed the gate. It never publishes filler to hit a number.
- Never a duplicate. Not the same episode, and never the same footage in a new cut, even with a different edit. A clip used once is finished forever.
- Clip ledger: every clip is stored with source URL, author, licence, licence URL and a frame signature. The engine refuses a clip when its URL or any sampled frame was used before. The finished file's sha256 is the second guard.
- Topic ledger: one real subject per episode, with an evidence URL and the date checked. A subject used once is never used again. A thin topic is dropped, never padded.
- Two formats per episode. The Short is 9:16, 20-45 s, one idea, hook in 1.5 s, captions for sound-off. The Long is 16:9, 3-6 minutes, chapters, and an open loop in the first 20 s. The Long is never a stretched Short.
- Originality: our own script, our own voice, our own pacing and graphics. Material borrowed from other people is credited and never the whole video.
- Self-critique: every run writes what still is not perfect and the one change for the next episode. The file lives in `analytics/` and is acted on.
- Kill switch: three failures in a row switch one platform off, with the reason in `loop/platforms.json`. The other platforms keep running.
- No spend, no paid service, no botting, no view manipulation, no duplicate upload. A published video is never deleted or replaced.

## State schema

```json
{
  "version": 3,
  "updated": "ISO-8601",
  "market": "one line repeating the market rule above",
  "focus": "venture-id or null",
  "ventures": [{"id": "v1", "name": "", "offer": "", "audience": "", "price": null, "status": "idea|validated|live|dead", "evidence": [], "notes": ""}],
  "tasks": [{"id": "t1", "venture": "v1", "role": "scout|builder|qa|ceo", "status": "pending|running|done|blocked", "priority": 1, "brief": "", "output": null, "blocked_reason": null, "updated": "ISO-8601"}],
  "log": [{"at": "ISO-8601", "task": "t1", "result": "done|blocked", "note": ""}]
}
```

## Loop rules

1. Read `STATE.json`. Any task left `running` by a dead run goes back to `pending`.
2. Pick the highest priority `pending` task; ties break toward the venture in `focus`.
3. Mark it `running` before sending work. One task per chat turn.
4. Send the matching `agents/<role>.md` plus the task `brief` to a Freebuff chat. It must stand alone: the worker sees nothing of this repo.
5. Read the reply. Write the output into the task, set `done` or `blocked`, append to `log`, bump `updated`.
6. Empty queue -> run `ceo` to refill. Never invent tasks to look busy.
7. Two rebuilds max per artifact. On the third failure, mark `blocked` and tell the human.

## Quality bar

Every task output must pass: a named buyer segment in a named market, a specific problem that segment already pays to solve, a specific deliverable, a price if it sells something, and evidence for every factual claim. Unverifiable claims are labelled unverified. A generic listicle, placeholder text, or invented number fails.

## Escalate to the human when

- a platform needs signup or identity verification
- money must be spent
- a decision is theirs: name, price, audience, tone
- a payment rail must be opened so a buyer can pay

Escalating means a short text to them with the one thing needed, not a stalled loop.

Publishing is no longer on this list: see the publish rule above.

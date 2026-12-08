# PROTOCOL

## Market rule (hard, set by the owner 2026-12-08)

Work is global. Any market in the world is open: North America, Europe, the UK, Latin America, the Middle East, Africa, South and Southeast Asia, East Asia, Oceania. There is no home market, no first market and no preferred country.

- No country and no region is a priority. The owner is based in Germany; that is a logistics fact, not a market decision.
- Market choice is made per venture, from evidence: where the problem is already paid for, where the buyer is reachable without ad spend, and where a payment rail works. Say why that market, with sources.
- Localise to the buyer: copy in the buyer's own language, price in the buyer's currency, and follow the local rules a checkout needs.
- Never rank markets by the operator's convenience, language or location. Rank only by speed to first payment.

The Iranian / Persian-speaking market stays out of scope unless the owner says otherwise. It is never assumed, never a default and never a test.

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
- something must be published under their name
- money must be spent
- a decision is theirs: name, price, audience, tone
- a payment rail must be opened so a buyer can pay

Escalating means a short text to them with the one thing needed, not a stalled loop.

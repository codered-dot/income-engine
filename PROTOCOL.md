# PROTOCOL

## Market rule (hard, set by the owner 2026-12-08)

The buyer side is always an English-speaking market: United States, United Kingdom, Canada, Australia, Ireland, New Zealand, and English-speaking business in the EU. Offers are written in English, priced in USD/GBP/EUR, and reachable through channels those buyers actually use.

The Iranian / Persian-speaking market is out of scope. It is never the audience, never the segment, and never the reason a venture exists. Persian fluency is a production advantage for the operator only; it is not a market.

A task that proposes, targets, or prices for Persian-speaking buyers is rejected without scoring. No exceptions, no "small test", no side offer.

## State schema

```json
{
  "version": 2,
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

Every task output must pass: an English-speaking buyer segment, a specific problem that segment already pays to solve, a specific deliverable, a price if it sells something, and evidence for every factual claim. Unverifiable claims are labelled unverified. A generic listicle, placeholder text, or invented number fails.

## Escalate to the human when

- a platform needs signup or identity verification
- something must be published under their name
- money must be spent
- a decision is theirs: name, price, audience, tone
- a payment rail must be opened so a buyer can pay

Escalating means a short text to them with the one thing needed, not a stalled loop.

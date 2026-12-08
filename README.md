# income-engine

Agentic income engine. Brain: Freebuff chats. Memory: this repo. Cost: zero.

## Market

Global. Every market in the world is open, and no country or region is a priority - not Germany, not the US, not the UK. Market choice is made per venture from evidence: where the problem is already paid for, where the buyer is reachable without ad spend, and where a payment rail works.

Copy is in the buyer's language, prices in the buyer's currency. The Iranian / Persian-speaking market stays out of scope unless the owner says otherwise. See `PROTOCOL.md`.

## Why this shape

The first version put the brain behind a paid LLM API. That was wrong for this owner: no card, no paid keys. So the thinking is done by Freebuff chats, which the operator (Buffy) wakes, briefs and supervises; GitHub holds state and artifacts so nothing is lost between runs.

## Loop

1. Read `STATE.json` from this repo.
2. Pick the highest-priority `pending` task. Requeue anything stuck in `running` from a dead run.
3. Send its brief to a Freebuff chat, wait for the result, read it.
4. Write the result back: `done` with output, or `blocked` with the reason. Append to `log`.
5. If the queue is empty, run the CEO task to refill it.
6. Escalate to the human only for: platform signup, identity verification, publishing under their name, spending money, opening a payment rail, or a decision that is theirs.

## Files

- `STATE.json` - single source of truth, schema in `PROTOCOL.md`
- `PROTOCOL.md` - the loop rules, the market rule and the quality bar
- `agents/*.md` - role briefs sent verbatim to the worker chat
- `artifacts/<venture-id>/` - whatever the builder produced

## Quality bar

Only work that could plausibly sell: a named buyer segment in a named market, a specific problem that segment already pays to solve, a specific deliverable, evidence behind every claim. No filler, no generic advice, no invented numbers. If a claim cannot be sourced, it is marked unverified.

## What this does not do

Agents do not pass platform identity checks, do not guarantee traffic, and do not earn money without a real offer someone pays for. Nothing here is a revenue promise.

# Quality router: which provider for which job

Labels from the 2026-12-16 check. Model names move; if the picker shows a
newer model in the same family, take it. Always turn reasoning on (see
`RESEARCH.md` for the exact steps).

## Pick by task

| Task | First choice | Second choice | Third choice | Why |
| --- | --- | --- | --- | --- |
| Long reasoning, research synthesis, hard decisions | AI Studio: Gemini 4 Hydrogen (Neon if offered), Thinking Extra high / High | Kimi: K3 or K3.1 Pro, effort Extreme | Qwen: Qwen3.8-Max + Thinking | Long thinking budgets on the largest models |
| Code: design, bug hunt, review | Kimi: K3 / K3.1 Pro, effort Extreme (K2.6 Advanced if K3 is gated) | Qwen: Qwen3.8-Max + Thinking | AI Studio: Gemini 4 thinking, or ChatGPT free with Think | Kimi's 2026 releases target coding and agentic work |
| Writing, rewriting, tone, structure | Qwen: Qwen3.8-Max (Thinking on for structure, off for fast drafts) | Kimi: K3 / K2.6 | ChatGPT free with Think | Strong long-form style control |
| Quick sourced answer | Z.ai GLM-5.4 (or Perplexity Best + Thinking if signed in) | Qwen + Search on | ChatGPT free | Fast, short answers |
| Planner work that fits in one small prompt | Z.ai GLM-5.4 | Qwen3.8-Max | DeepSeek | Free guest access is easy on Qwen and Z.ai |

Do not turn on Search or Deep Research unless the task needs live sources.
Search slows the answer and adds links to check.

## Second-opinion review

Use two different model families, not two Qwen or two Kimi runs.

| Main run | Reviewer |
| --- | --- |
| AI Studio (Gemini) | Kimi or Qwen |
| Kimi | AI Studio or Qwen |
| Qwen | AI Studio or Kimi |
| Z.ai (GLM) | Qwen or AI Studio |

Protocol:

1. Run the work prompt on provider A. Save the clean answer to
   `.tmp/bridge/a.md` (use `--record-answer`).
2. Fill `bridge/prompts/second-opinion.md` with the original task and A's
   answer. Run it on provider B with the best reasoning mode on.
3. Compare: verdict (`KEEP`, `REVISE`, `REJECT`), errors, missing evidence.
4. A factual conflict is not settled by a vote. Check the source link and date
   yourself, or mark the claim `UNVERIFIED`.
5. Keep the corrected answer. Record both runs:
   `node bridge/ask.mjs --provider=<b> --record-answer=.tmp/bridge/b.txt --out=.tmp/bridge/review.md`.

## Limits and rotation at midnight

- One request at a time, at human speed. No bulk loops, no parallel tabs.
- A provider that says "limit reached" or asks for verification is done for
  now. Switch to the next provider in the table. Do not retry around the block.
- Order for a long task: AI Studio first (deep thinking), then Kimi, then Qwen.
  Keep Z.ai, DeepSeek, Grok, ChatGPT, Perplexity and Mistral as backup.
- Log the run in `bridge/state.json` with `--record-answer` so the next chat
  can see what was used and when.
- Never paste secrets, API keys, private buyer data or other people's personal
  data into a free chat. Free tiers may use input for training.

## Feed results back into income-engine

Put the answer where the repo already keeps that kind of work. Never paste raw
model output unchecked.

| Result | Where it goes | Rule |
| --- | --- | --- |
| Research, evidence, comparisons | `research/YYYY-MM-DD-<topic>.md` | Every claim gets a link and a date, or `UNVERIFIED`. Match the existing style in `research/2026-12-16-agent-data-product-research.md`. |
| Plans and architecture | `plans/<topic>.md` | State the decision, the evidence and the next step. |
| Venture, task or log updates | `STATE.json` | Follow the schema and loop rules in `PROTOCOL.md`. |
| Public copy, articles, docs | `docs/` or the matching content folder (`blog/`, `devto/`) | Check facts, links and prices. No filler. |
| Paid buyer reports | Do not use the bridge for them | Reports come from the `fulfil` path and repo data only. |

House rules from `PROTOCOL.md` still apply: evidence for every factual claim,
label unverified claims, no padding, no spend.

Working rules:

- Keep raw prompts and answers in `.tmp/bridge/` (git-ignored). Commit only the
  cleaned, reviewed result.
- Do not commit `raw.txt`, packs, browser profiles, cookies or passwords.
- Say which provider and model produced a draft when it matters, for example
  in the commit body: `research: add X (draft: kimi K3, reviewed by hand)`.
- Check the result before commit: one fact check pass, one link check pass,
  then `node --test "bridge/test/*.test.mjs"` if you touched `bridge/`.
- Small commits with a clear message. Do not push until the owner asks.

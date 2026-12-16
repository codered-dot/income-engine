# Manual fallback procedure

Use this when Freebuff hours are gone and a piece of work needs a strong
reasoning model. You drive the provider's own chat UI in your own persistent
cloud browser. The script only builds the pack and cleans the answer.

Why manual: every provider we checked on 2026-12-16 forbids bots or automated
access to its chat UI. See `bridge/RESEARCH.md`.

## Accounts: what Buffy signs in or creates

Use the project Gmail `tasdit44@gmail.com` where the provider offers email or
Google sign-in. Never ask Master for a password. Never write a password, code
or recovery phrase into the repo, a prompt or a chat.

| Provider | URL | Account | Sign-in route |
| --- | --- | --- | --- |
| Google AI Studio | https://aistudio.google.com/prompts/new_chat | Needed (Google account) | Google sign-in with tasdit44@gmail.com |
| Qwen Chat | https://chat.qwen.ai | Optional; sign in to raise limits | Google, or email code to tasdit44@gmail.com |
| Kimi | https://www.kimi.ai | Needed in practice for K3.x | Email code to tasdit44@gmail.com or Google |
| Z.ai | https://chat.z.ai | Optional; sign in for GLM-5.4/5.3 | Google or email |
| DeepSeek | https://chat.deepseek.com | Required | Email or Google |
| Grok | https://grok.com | Required | Email or the project X account |
| ChatGPT | https://chatgpt.com | Needed for the strongest free mode | Email or Google |
| Perplexity | https://www.perplexity.ai | Required | Email or Google |
| Mistral Vibe | https://chat.mistral.ai | Required for full features | Email or Google |

Do not create a second account to get around a limit. Qwen, Kimi and
Perplexity terms forbid that.

If a one-time email code is sent to `tasdit44@gmail.com`, read it only from the
project mailbox and type it into the provider page. Do not save it anywhere.

## Hard stops

Stop at once and tell the user when you see:

- "Verify it's you", "Verify your identity", a two-step code, a passkey prompt
  or a phone check.
- A CAPTCHA or "verify you are human" / "Access Verification" slider.
- "Too many attempts", a region block, or a demand for payment or a card.
- A page that asks for a password when you expected an active session.

Do not solve the check, do not switch on a VPN or proxy to get around a block,
and do not retry in a loop. Pick a different provider from `bridge/ROUTER.md`
or report the block.

## The manual loop

Run from the repo root.

1. Pick the provider with `bridge/ROUTER.md` and make the prompt file:

   ```bash
   mkdir -p .tmp/bridge
   # write .tmp/bridge/in.md, or start from a template in bridge/prompts/
   ```

2. Build the pack:

   ```bash
   node bridge/ask.mjs --manual --provider=aistudio \
     --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
   ```

   `--raw-prompt` drops the answer contract if you do not want it.

3. Open `pack.md` and follow the steps: provider URL, model, thinking level,
   finish signals, stop rules. Use the provider's quick card:
   `aistudio.md`, `qwen.md`, `kimi.md`, or `other-providers.md`.

4. Open the provider in your persistent cloud browser. Check the model and
   thinking mode are what the pack says.

5. Paste the prompt text from between the fences. Send it. Wait for the finish
   signals. If the answer pauses with a Continue button, click Continue.

6. Copy the full answer into `.tmp/bridge/raw.txt` (or save the page text).
   Do not edit it by hand and do not include your own notes in the same file.

7. Clean it and record the use:

   ```bash
   node bridge/ask.mjs --provider=aistudio \
     --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
   ```

   Add `--html` when the saved file is HTML. The command strips UI lines such
   as `Thinking…`, `Copy`, `Regenerate` and updates `bridge/state.json`.

8. Review `out.md`. Check every link and date. Mark what you cannot check as
   `UNVERIFIED`. A model answer is a draft, not a source.

9. Second opinion for important work: fill `bridge/prompts/second-opinion.md`
   with the task and `out.md`, and run it on a provider from another model
   family (see `ROUTER.md`).

10. Put the reviewed result in the right repo folder (see `ROUTER.md`,
    "Feed results back into income-engine"). Keep scratch files in
    `.tmp/bridge/`.

11. If a provider hit a limit, note it in `state.json` with `--reset` only
    when the limit is over. The record commands keep `last_used` and
    `last_result` current.

## Prompt templates

Ready to copy into `.tmp/bridge/in.md` and edit:

| File | Use for |
| --- | --- |
| `bridge/prompts/reasoning.md` | Decisions, research synthesis, hard analysis |
| `bridge/prompts/code.md` | Code review, bug hunt, design, implementation plan |
| `bridge/prompts/writing.md` | Articles, copy, rewriting, tone |
| `bridge/prompts/second-opinion.md` | Reviewer run on a second provider |

## What the script can and cannot do

- It can: build the pack, clean a saved answer, track state, and run a
  provider automatically only if its registry entry is `allowed` with a
  recorded policy basis.
- It cannot: sign in for you, solve a CAPTCHA or verification step, or drive a
  manual_only provider. Today all nine providers are manual_only.

## State commands

```bash
node bridge/ask.mjs --list
node bridge/ask.mjs --provider=aistudio --mark-signed-in   # after you sign in for automation
node bridge/ask.mjs --provider=aistudio --reset            # clear cooldown and flags
```

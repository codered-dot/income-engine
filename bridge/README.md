# Overflow web bridge

When Freebuff daily hours run out, the goal is to keep top quality with the best
free reasoning models through their own chat web UIs. No API keys, no card, no
API billing, zero spend.

This folder gives you three things:

1. **A manual-first workflow.** One command builds a ready pack for a provider:
   URL, model steps, finish signals, stop rules, the prompt, and the command
   that cleans and records the answer.
2. **Tested bridge logic.** Policy gate, fallback order, `state.json` login and
   quota status, hard stop on sign-in verification or CAPTCHA, answer
   extraction to Markdown. All tested with fake pages, no browser needed.
3. **Research and routing docs.** Real UI steps and terms checked on 2026-12-16.

## The rule: terms first

Every provider researched on 2026-12-16 has terms that forbid bots, scripts or
automated access to the consumer chat UI. So every provider in
`bridge/providers.json` is marked **`manual_only`**.

The script **does not drive these chat UIs**. It prints the manual pack and
cleans your answer. Automation exists in the code and is tested, but it runs a
provider only when its registry entry has:

- `"automation_policy": "allowed"`, and
- a filled `"policy_basis"` (the terms or written permission that allow it).

No flag overrides the gate. Do not bypass a paywall, CAPTCHA, login
verification, region block or rate limit. See [RESEARCH.md](RESEARCH.md).

## Files

| Path | What it is |
| --- | --- |
| `ask.mjs` | One CLI: manual pack, record answer, list state, fallback run |
| `providers.json` | Per-provider registry: URL, model steps, finish signals, walls, policy, guide |
| `state.json` | Per-provider login and quota status. No secrets. |
| `lib/engine.mjs` | Policy gate, fallback, hard stop, manual pack builder |
| `lib/extract.mjs` | HTML and text answer to clean Markdown |
| `lib/detect.mjs` | Wall detection (verification, CAPTCHA, sign-in, rate limit) and finished-answer detection |
| `lib/state.mjs` | State load, save, merge, cooldown, mark result |
| `lib/driver-playwright.mjs` | Optional Playwright driver (loaded only for an allowed provider) |
| `test/` | 42 tests with mocked pages and a fake driver |
| `manual/MANUAL.md` | The full manual fallback procedure |
| `manual/aistudio.md`, `manual/qwen.md`, `manual/kimi.md` | Quick cards for the top three |
| `manual/other-providers.md` | Quick cards for Z.ai, DeepSeek, Grok, ChatGPT, Perplexity, Mistral |
| `prompts/` | Ready prompt templates: reasoning, code, writing, second opinion |
| `ROUTER.md` | Which model for which job, second opinion, how to feed results back |
| `RESEARCH.md` | UI research, terms quotes, sources, what was not verified |

## Quick start at midnight

Run from the repo root. Put scratch files in `.tmp/bridge/` (git-ignored).

```bash
mkdir -p .tmp/bridge
node bridge/ask.mjs --list
```

### 1. Build the manual pack

```bash
node bridge/ask.mjs --manual --provider=aistudio \
  --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
```

Open `pack.md`. It has the URL, the model and thinking steps, the finish
signals, the stop rules and the prompt to paste. The prompt gets an answer
contract appended: final answer only, Markdown, mark unverified claims.

### 2. Do the run in your own browser

Follow the pack. Use the provider id from the list: `aistudio`, `qwen`, `kimi`,
`zai`, `deepseek`, `grok`, `chatgpt`, `perplexity`, `mistral`.

Save the full answer text to `.tmp/bridge/raw.txt`.

### 3. Clean it and record the use

```bash
node bridge/ask.mjs --provider=aistudio \
  --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
```

This strips UI lines (`Thinking…`, `Copy`, `Regenerate`), writes clean Markdown,
and updates `state.json` (`last_used`, `last_result`, `quota`). Add `--html`
when you saved the page as HTML. Leave `--out` off to print to stdout.

### Second opinion

Run `prompts/second-opinion.md` on a second provider from another model family
(see [ROUTER.md](ROUTER.md)) with the first answer inside it.

## Automation (only for an allowed provider)

Today no provider is allowed, so this path refuses with exit code 3 and points
to the manual flow. If a provider's terms later allow automation (or you have
written permission), record that in `providers.json`:

1. Set `"automation_policy": "allowed"` and write the permission in
   `"policy_basis"` with a source or reference.
2. Check the `automation` selectors in `providers.json` against the live UI
   with a human at the keyboard, then set `"verified_against_live_ui": true`.
3. Sign in by hand in the persistent profile (the script never signs in) and
   run `node bridge/ask.mjs --provider=<id> --mark-signed-in`.

Then:

```bash
node bridge/ask.mjs --provider=aistudio,qwen,kimi --prompt-file=in.md > out.md
node bridge/ask.mjs --all --prompt-file=in.md --out=out.md
```

Fallback: the CLI tries providers in the order you give. A provider that is
manual_only, needs a human, is cooling down, is signed out, hits a rate limit
or fails is skipped and the next provider gets the turn. The first good answer
wins and is written to `--out` or stdout.

Playwright is already in the repo root `package.json`. It is imported only when
an allowed provider is actually run:

```bash
npm install
npx playwright install chromium
```

The browser profile lives outside the repo:
`$BRIDGE_PROFILE_DIR` or `~/.config/income-engine-bridge/profile`. Never commit
a profile, cookies or passwords.

### Options

| Option | Meaning |
| --- | --- |
| `--provider=<id[,id...]>` | Providers in fallback order. Repeatable. |
| `--all` | Every provider in registry order. |
| `--prompt-file=<path>` / `--prompt=<text>` | The prompt. |
| `--manual` | Print the manual pack for the first provider. |
| `--raw-prompt` | With `--manual`: no answer contract. |
| `--record-answer=<path>` | Clean a saved answer and record the manual use. |
| `--html` | With `--record-answer`: the saved file is HTML. |
| `--out=<path>` | Write the answer to a file (default: stdout). |
| `--state=<path>` | State file (default `bridge/state.json`). |
| `--registry=<path>` | Registry file (default `bridge/providers.json`). |
| `--driver=<path>` | Module exporting `createDriver()` (tests and custom drivers). |
| `--profile=<dir>` | Browser profile dir for automation. |
| `--timeout-ms`, `--poll-ms`, `--stable-polls` | Answer wait limits. Default 600000, 750, 4. |
| `--headless` / `--headed` | Browser mode for automation. Default headed. |
| `--mark-signed-in` / `--reset` | Clear flags for one provider after a human action. |
| `--list [--json]` | Providers, policy and state. |

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Answer ready (or pack printed, or state updated) |
| 2 | Usage error, unknown provider, bad registry |
| 3 | No automatable provider: all selected are manual_only |
| 4 | Every allowed provider failed |
| 5 | A provider needs a human: sign-in, verification or CAPTCHA |
| 6 | Could not extract an answer from the saved file |

## state.json

Per provider: `automation_policy`, `auth` (`unknown`, `signed_in`, `signed_out`,
`verification_required`), `quota` (`unknown`, `ok`, `limited`, `exhausted`),
`cooldown_until`, `last_used`, `last_result`, `last_message`, `needs_human`.

- A rate limit or quota stop sets `cooldown_until` to the next UTC midnight.
- Sign-in, verification and CAPTCHA add a `needs_human` flag. The bridge then
  skips that provider until a human fixes it and runs `--mark-signed-in` (or
  `--reset`).
- `--record-answer` (manual use) updates `last_used`, `last_result` and `quota`
  only. It does not mark the automation profile as signed in.

No secrets, cookies or passwords go in `state.json`.

## Tests

```bash
node --test "bridge/test/*.test.mjs"
```

No browser and no `node_modules` needed. The tests cover HTML and text
extraction, wall and finished-answer detection, the policy gate, fallback
order, the verification hard stop, cooldown, state merge, the CLI, and the
shipped registry (every provider manual_only, every guide file present,
selectors marked unverified).

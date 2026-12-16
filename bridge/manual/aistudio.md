# Quick card: Google AI Studio (`aistudio`)

- **Policy:** manual only (terms say "not for consumer use"; Google does not
  confirm agent operation). Never automate this page.
- **URL:** https://aistudio.google.com/prompts/new_chat
- **Sign in:** Google account `tasdit44@gmail.com`. The strongest model
  (Gemini 4 Neon) needs a paid tier or Google AI Pro/Ultra; on a free account
  use Gemini 4 Hydrogen.
- **Best reasoning mode:**
  1. Open the **Run settings** panel on the right.
  2. Model: **Gemini 4 Hydrogen** (or Gemini 4 Neon if your account lists it).
  3. **Thinking level:** **Extra high** (xhigh) if shown, otherwise **High**.
  4. Paste the prompt. Click **Run** or press Ctrl+Enter.
- **Finished:** Run button is back, streaming stopped, copy and thumb buttons
  show under the answer, text stable for about 3 seconds.
- **Hard stop:** Google says it is you / asks for a code or phone / shows
  "Access Restricted" or a security check. Stop, tell the user.
- **Use it for:** long reasoning, research synthesis, hard decisions.
- **Reviewer partner:** Kimi or Qwen.

```bash
node bridge/ask.mjs --manual --provider=aistudio --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
# do the run by hand, save the answer to .tmp/bridge/raw.txt
node bridge/ask.mjs --provider=aistudio --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
```

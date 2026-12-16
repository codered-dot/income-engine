# Quick card: Qwen Chat (`qwen`)

- **Policy:** manual only (terms forbid "using bots to access" and automated
  extraction of output). Never automate this page.
- **URL:** https://chat.qwen.ai
- **Sign in:** optional. Guests got the flagship model in Nov 2026; sign in
  with Google or an email code to `tasdit44@gmail.com` to raise limits.
- **Best reasoning mode:**
  1. Open the model picker at the **top left**. Pick **Qwen3.8-Max** (or
     **Qwen3-Max-Thinking** if it is listed).
  2. Under the input box, turn **Thinking** on.
  3. Leave Search and Deep Research off unless the task needs live sources.
  4. Paste the prompt and send it.
- **Finished:** Stop turns back into Send, Copy and Regenerate show, text
  stable for about 3 seconds.
- **Hard stop:** "Access Verification" or a slider CAPTCHA. Do not touch the
  slider. Do not paste huge documents (over about 128 KB raised the CAPTCHA
  risk). Stop and tell the user.
- **Use it for:** writing, code, general reasoning. Reviewer partner: AI Studio
  or Kimi.

```bash
node bridge/ask.mjs --manual --provider=qwen --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
# do the run by hand, save the answer to .tmp/bridge/raw.txt
node bridge/ask.mjs --provider=qwen --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
```

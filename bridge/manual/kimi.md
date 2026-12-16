# Quick card: Kimi (`kimi`)

- **Policy:** manual only (terms forbid "bots, crawlers, scripts, scraping
  tools, automated workflows" to access or interact with the service). Never
  automate this page.
- **URL:** https://www.kimi.ai (use kimi.ai, not kimi.com which needs phone
  sign-up in mainland China).
- **Sign in:** account needed in practice for K3.x; use `tasdit44@gmail.com`.
- **Best reasoning mode:**
  1. Open the model switcher **above the input box**.
  2. Pick **K3** or **K3.1 Pro** if listed (K2.6 if K3 is gated).
  3. Set reasoning effort to **Extreme** (K2.6: **Advanced**).
  4. Paste the prompt and send it.
- **Finished:** Stop gone, Copy and Regenerate show, text stable for about
  3 seconds. If it says "Too many people are chatting with Kimi", the tier is
  busy or fell back to a weaker model: switch provider.
- **Hard stop:** any sign-in verification or code prompt you did not expect.
  Stop and tell the user.
- **Use it for:** code, design, review, hard reasoning. Reviewer partner:
  AI Studio or Qwen.

```bash
node bridge/ask.mjs --manual --provider=kimi --prompt-file=.tmp/bridge/in.md > .tmp/bridge/pack.md
# do the run by hand, save the answer to .tmp/bridge/raw.txt
node bridge/ask.mjs --provider=kimi --record-answer=.tmp/bridge/raw.txt --out=.tmp/bridge/out.md
```

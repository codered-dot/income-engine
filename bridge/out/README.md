# VIDEO prompt pack — overflow chatbot run (2026-12-17)

Master runs this by hand. The pipeline executes only what the model answers.

## Provider choice

- Provider: **Google AI Studio** — https://aistudio.google.com/prompts/new_chat
- Account: project Google account (manual sign-in only).
- Model: **Gemini 4 Hydrogen**; switch to **Gemini 4 Neon** if the account lists it.
- Thinking level: **Extra High (xhigh)**; if not shown, **High**.
- Why: the 2026-12-17 quality plan was written by Gemini 4 Hydrogen at Extra
  High in AI Studio, so it has the strongest context fit for this pack.
- Manual only: paste the prompt yourself. Never automate the page, never
  bypass a sign-in, CAPTCHA or limit. No spend.

## Files

- `2026-12-17-video-quality-prompt.md` — the exact prompt to paste. Copy the
  text between the `=== PROMPT START ===` and `=== PROMPT END ===` markers.
- `2026-12-17-video-quality-answer-format.md` — optional checklist for
  reviewing the model answer before the pipeline uses it.

## Steps

1. Open AI Studio, start a new chat, set model and thinking level.
2. Paste the prompt from `2026-12-17-video-quality-prompt.md`.
3. Wait until the run button is back and the answer is stable for 3 seconds.
4. Save the full answer without edits as `bridge/out/2026-12-17-ai-studio-answer.md`
   (or bring it back in chat).
5. The pipeline will read the answer, verify every link, date and number, and
   execute only the explicit decisions. Creative choices not in the answer are
   not invented.

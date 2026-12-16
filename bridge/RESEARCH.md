# Research: free reasoning chat UIs and their terms

**Checked:** 2026-12-16
**Method:** public terms pages, help centres, product pages and recent reviews
found by web search. No provider UI was opened in a signed-in browser for this
check. UI selectors and labels change; treat every UI step as "read the live
screen" and every selector as a starting point.

**Result for the bridge:** all nine providers below forbid or do not confirm
automation of their consumer chat UI. All are `manual_only` in
`bridge/providers.json`. The bridge drives none of them. Use the manual packs.

## Summary

| Provider (id) | URL | Best reasoning mode | Login for the best | Walls | Terms on automating the chat UI | Bridge mode |
| --- | --- | --- | --- | --- | --- | --- |
| Google AI Studio (`aistudio`) | https://aistudio.google.com/prompts/new_chat | Gemini 4 Hydrogen (Neon if offered), Thinking level Extra high / High | Google account; Neon needs paid tier or Google AI Pro/Ultra | Google sign-in may reject automated browsers; security checks; 403 Access Restricted | Unclear, leaning not permitted ("not for consumer use"; no agent confirmation) | manual_only |
| Qwen Chat (`qwen`) | https://chat.qwen.ai | Qwen3.8-Max + Thinking on | Optional; guests get flagship, sign in raises limits | Alibaba WAF CAPTCHA slider; large payloads (over about 128 KB) trigger it | Forbidden: "using bots to access", "extracting ... through automated or programmatic means" | manual_only |
| Kimi (`kimi`) | https://www.kimi.ai | K3 or K3.1 Pro, effort Extreme | Account needed in practice for K3.x | Login gating; busy fallback message | Forbidden: "bots, crawlers, scripts, scraping tools, automated workflows" without written permission | manual_only |
| Z.ai GLM (`zai`) | https://chat.z.ai | GLM-5.4, thinking effort max | Optional; sign in for 5.4/5.3 | Not verified for 2026 | Forbidden: "page scraping, social bots, spiders, or other automated means to access this service" | manual_only |
| DeepSeek (`deepseek`) | https://chat.deepseek.com | V4.1-Flash + DeepThink if shown | Required | Login wall | Forbidden: scraping or copying by robots, crawlers, automated setups | manual_only |
| Grok (`grok`) | https://grok.com | Mode: Expert (Heavy if offered) | Required since 2026-10-15 | Sign-up wall; stronger anti-bot checks | Forbidden: "using bots to access", scraping or reselling output | manual_only |
| ChatGPT (`chatgpt`) | https://chatgpt.com | Strongest free model + Think / highest level | Account needed for the strongest free mode | Cloudflare bot checks (JA4/TLS, Turnstile); regional login walls | Forbidden: "automatically or programmatically extract data or Output" | manual_only |
| Perplexity (`perplexity`) | https://www.perplexity.ai | Best + Thinking on | Effectively required (logged-out access ended 2026-11-12) | Login wall, bot fingerprinting | Forbidden: bots, scripts, robots, scrapers (5.2(d), 5.2(l)) | manual_only |
| Mistral Vibe, formerly Le Chat (`mistral`) | https://chat.mistral.ai | Think (Magistral) | Account required for full features | Not verified for 2026 | Forbidden without written authorization: may not "combine Le Chat with ... any other software" | manual_only |

## Provider details

### Google AI Studio

- **URL:** https://aistudio.google.com/prompts/new_chat (Playground chat).
  Build mode is a separate surface.
- **Model picker:** open the right-hand **Run settings** panel. Model list:
  Gemini 4 Hydrogen (reported default), Gemini 4 Carbon (levels low, medium,
  high), Gemini 4 Neon (adds xhigh; gated to paid Gemini API tier or Google AI
  Pro/Ultra). **Thinking level:** low, medium, high (default), xhigh on
  Neon/Hydrogen. Pick Extra high (xhigh) when shown, else High.
- **Not verified:** the exact UI label for xhigh ("Extra high"?) and which
  models a free account sees.
- **Finished:** Run button returns, streaming stops, copy and thumb buttons
  show, text stops changing for about 3 seconds.
- **Walls:** Google may refuse sign-in from browsers controlled by software
  automation. AI Studio may show automated security checks, 403 Access
  Restricted, or a phone/project verification step.
- **Terms:** Gemini API Additional Terms of Service, effective 2026-03-23:
  "Use of Google AI Studio and Gemini API is for developers building with
  Google AI models for professional or business purposes, not for consumer
  use." No explicit bot clause. Google community and staff answers on
  2026-10-31 and 2026-12-14 said browser automation by an agent is not
  confirmed permitted. Sources:
  - https://ai.google.dev/gemini-api/terms
  - https://support.google.com/accounts/answer/7675428
  - https://discuss.ai.google.dev/t/is-it-ok-for-my-ai-agent-to-use-ai-studio-for-me/213854
  - https://aistudio.google.com/docs/troubleshoot-ai-studio

### Qwen Chat

- **URL:** https://chat.qwen.ai
- **Model picker:** top-left model picker. Pick Qwen3.8-Max (or
  Qwen3-Max-Thinking if listed). Under the input box, turn **Thinking** on.
  Leave Search and Deep Research off unless you need live sources.
- **Login:** not required to start; guests received the flagship (reported
  2026-11-17). Sign in by email code to `tasdit44@gmail.com`, Google, GitHub or
  Apple to raise limits.
- **Finished:** Stop turns back into Send; Copy and Regenerate show; text
  stable about 3 seconds.
- **Walls:** Alibaba WAF CAPTCHA, often a slider: "Access Verification -
  please complete the operation to verify that you are a real person". Large
  payloads (over about 128 KB) and fast use raise the risk.
- **Terms:** Service Agreement effective 2026-09-10, II.2: you may not use the
  Service for "Modifying, copying, leasing, selling, distributing, or
  manipulating our Service; using bots to access the Service", or "Extracting
  data or outputting content through automated or programmatic means", or
  "Circumvent any rate limit or access restriction, or any safeguards". I.4:
  "The Services are for private and non-commercial use only."
  - https://qwen.ai/termsservice?language=en-US
  - https://chat.qwen.ai/legal-agreement/terms-of-service
  - https://qwen.ai/usagepolicy

### Kimi

- **URL:** https://www.kimi.ai (international). `kimi.com` is mainland China
  and needs phone sign-up. Use kimi.ai.
- **Model picker:** model switcher above the input box. K2.6 (Standard /
  Advanced), K3 (Standard / Advanced / Extreme), K3.1 Pro (live by Dec 2026).
  Pick the strongest offered and set effort to Extreme (K2.6: Advanced).
  Thinking is tied to model and effort; there is no separate toggle.
- **Login:** account needed in practice for K3.x. Free tier is credit-gated;
  "Too many people are chatting with Kimi" was seen in Nov 2026, with fallback
  to K2.6 Instant.
- **Finished:** Stop gone, Copy and Regenerate show, text stable.
- **Walls:** login gating, busy fallback. Anti-bot behaviour not verified.
- **Terms:** Terms of Service effective 2026-11-05 (NOVASCENT PRIVATE LIMITED,
  Singapore), section 2: you may not "(c) use bots, crawlers, scripts,
  scraping tools, automated workflows, or similar technologies to access or
  interact with the Services, except as expressly authorized by us in writing"
  or "(d) submit high-volume, duplicative, or automated requests".
  - https://www.kimi.ai/user/agreement/en/modelUse?version=v2
  - https://www.kimi.ai/help/others/model-mode-selection

### Z.ai (GLM)

- **URL:** https://chat.z.ai
- **Model picker:** selector in the composer. GLM-5.4, GLM-5.3 (sign in) or
  GLM-5.3-Flash (guest). Three-level thinking-effort slider; pick the highest.
  Thinking is always on for 5.4/5.3.
- **Finished:** Stop gone, Copy and Regenerate show, text stable.
- **Walls:** not verified for 2026. Treat any verification screen as a stop.
- **Terms:** Terms of Use updated 2026-12-05: no "deep linking, page scraping,
  social bots, spiders, or other automated means to access this service"; no
  bypassing security measures.
  - https://docs.z.ai/legal-agreement/terms-of-use
  - https://docs.z.ai/guides/capabilities/thinking-mode

### DeepSeek

- **URL:** https://chat.deepseek.com
- **Model picker:** web served DeepSeek V4.1-Flash (Oct 2026). DeepThink,
  Expert Mode and automatic thinking were reported differently during 2026.
  Turn DeepThink on if the toggle is shown; otherwise thinking is automatic.
- **Login:** required.
- **Finished:** Stop replaced by Send; Copy and Regenerate in the footer. Long
  answers can pause with a Continue button. "Server busy, please try again
  later." is a busy state.
- **Walls:** login wall. No CAPTCHA reported for this domain in 2026.
- **Terms:** Terms of Use 3.5 bans scraping or copying the Service or its
  content by robots, crawlers, other automated setups or mirroring (read in the
  Chinese original via a secondary analysis; English page linked).
  - https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html
  - https://cdn.deepseek.com/policies/zh-CN/deepseek-terms-of-use.html

### Grok

- **URL:** https://grok.com
- **Model picker:** mode picker: Auto, Fast (default), Expert, Heavy. Pick
  Expert; Heavy only if offered. Auto routes between Fast and Expert.
  Personality presets are separate.
- **Login:** required since 2026-10-15 (sign-up wall before first answer).
- **Finished:** Stop gone, copy and regenerate icons show, text stable.
- **Walls:** sign-up wall; anti-bot defences grew stronger in 2026.
- **Terms:** xAI Acceptable Use Policy and Terms: no "using bots to access"
  the Service, no scraping or reselling Input or Output, no bypassing systems
  or protective measures.
  - https://x.ai/legal/acceptable-use-policy
  - https://x.ai/terms-of-service

### ChatGPT

- **URL:** https://chatgpt.com
- **Model picker:** strongest model your plan shows. Help centre (late 2026):
  GPT-6 with thinking levels Instant / Medium / High / Extra High, GPT-6.2,
  Pro; Free and Go get GPT-5.6 Luna with Think. Turn Think on or pick the
  highest level shown.
- **Login:** account needed for the strongest free mode.
- **Finished:** Stop button (`button[data-testid="stop-button"]` or Stop text)
  is gone; "Answer now" during extended thinking is not finished; Copy and
  Regenerate show; text stable.
- **Walls:** Cloudflare bot checks (JA4/TLS fingerprinting, Turnstile) on
  logged-out traffic; regional login walls appeared in 2026.
- **Terms:** OpenAI Terms of Use effective 2026-01-01: no "Automatically or
  programmatically extract data or Output"; no circumventing rate limits or
  protective measures.
  - https://openai.com/policies/terms-of-use
  - https://help.openai.com/en/articles/11909943-gpt

### Perplexity

- **URL:** https://www.perplexity.ai
- **Model picker:** Search mode, model Best, Thinking toggle on. Deep Research
  for long sourced reports. Model Council is paid Max.
- **Login:** effectively required (logged-out access blocked and endpoint
  discontinued 2026-11-12).
- **Finished:** Stop gone, Share and Copy show, source list stops growing.
- **Walls:** login wall, bot fingerprinting.
- **Terms:** Terms of Service effective 2026-01-23, 5.2(d) bars automation
  software (bots), scripts or hacks that modify the Services or bypass limits;
  5.2(l) bars robots, spiders, crawlers, scrapers or other automatic processes.
  - https://www.perplexity.ai/hub/legal/terms-of-service

### Mistral Vibe (formerly Le Chat)

- **URL:** https://chat.mistral.ai
- **Model picker:** Think toggle in the composer (Magistral); Pure Thinking if
  shown. Chat and Work merged in Sept 2026 as Vibe.
- **Login:** account required for full features.
- **Finished:** Stop gone, Copy and Regenerate show, text stable.
- **Walls:** plan-gated features. Anti-bot behaviour not verified.
- **Terms:** Le Chat section: use only for your own personal purposes or
  internal business needs; "You may not integrate or combine Le Chat with Your
  Offerings or any other software, hardware, or other technology ... without
  our prior written authorization". Consumer terms also bar extracting content
  other than as permitted.
  - https://mistral.ai/terms-of-service/
  - https://docs.mistral.ai/le-chat/conversation/think-mode

## What was not verified

- Exact AI Studio DOM today (stop and copy selectors, xhigh label, whether Neon
  or xhigh is shown to a free account).
- DeepSeek's current toggle set (DeepThink vs automatic thinking).
- Grok mode list beyond the Aug 2026 read.
- Kimi consumer UI labels (K3 vs K3.1 Pro vs K2.8 naming changes).
- CAPTCHA and Cloudflare status for chat.z.ai, kimi.ai, chat.mistral.ai, and
  AI Studio itself (only Google sign-in refusal is documented).
- Whether the Mistral Think controls kept their labels in the merged Vibe UI.
- The English wording of DeepSeek's anti-crawler clause.

## Why nothing is automated

The user rule for this bridge is: do not build anything that bypasses
paywalls, CAPTCHAs or terms of service; mark a provider "manual only" when its
terms forbid automation. On 2026-12-16 every target provider falls in that
group. The tested automation engine stays in the repo for a provider whose
terms allow it (or with written permission recorded in `policy_basis`). Until
then, all runs go through `bridge/manual/MANUAL.md`.

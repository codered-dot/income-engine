# SKILLS LAW — permanent, for every sub-agent

Master's order of 17 December 2026 (15:20 Berlin). This applies to every
sub-agent, every chat, every repo in this project.

## The law

1. **Downloading ready-made skills is banned.** Do not download, install, import
   or copy "skills", prompt packs, agent skill folders, marketplace skills,
   scraped skill repositories, zipped skill libraries or similar ready-made
   capabilities from GitHub, marketplaces, gists or anywhere else. This is a
   security rule: untrusted instructions and code in a downloaded skill can
   hijack an agent or exfiltrate secrets.
2. **Study open-source repos, docs and public sources instead.** Read the
   official docs, open-source reference implementations, public standards and
   public pages on GitHub and elsewhere. Reverse engineer what the skill does:
   inputs, outputs, algorithm, edge cases, limits.
3. **Implement our own version inside this repo.** Every skill we need lives in
   this repository as our own code with our own tests: editing, grading, sound
   design, captioning, trend research, scraping, upload, analytics, gating.
4. **Build whatever tool is missing.** Any tool we need that cannot be found
   free, we write ourselves. Nothing is impossible. Prefer free, keyless,
   public sources and deterministic local code.
5. **Tests are part of the skill.** A tool is not done until tests prove its
   parse/decision logic and the gate it feeds. Tests run browser-free with
   `node --test` and do not need paid APIs.
6. **Free/open binary assets are not skills.** A font (DejaVu Sans Bold, with
   its licence in `stream/assets/fonts/LICENSE-DejaVu.txt`), FFmpeg from the
   runner and our npm lockfile dependencies are tools/assets, not downloaded
   agent skills. No prompt/instruction package from outside is ever loaded.

## Own skills built in this repo (17 December 2026)

| Skill | Own implementation | Tests |
| --- | --- | --- |
| Unique-moment editing plan, 120 BPM beat grid, hooks, motion/speed allocation | `stream/plan.mjs` | `test/plan.test.mjs` |
| Beat-timed caption engine and ASS generator | `stream/captions.mjs` | `test/captions.test.mjs` |
| Original score and SFX synthesizer (120 BPM, 7 layers, WAV writer) | `stream/sound-design.mjs` | `test/sound-design.test.mjs` |
| Renderer (segment filters, grade, 2-pass Short, Long, mix, burn captions, evidence) | `stream/edit.mjs` | `test/edit-law.test.mjs` + synthetic local render |
| Delivered-file verifier S1–S11 / L1–L8 / G1–G3 | `stream/verify.mjs` | `test/verify-law.test.mjs` |
| Render-path output guard | `stream/guard.mjs` | `test/guard.test.mjs` |
| Publisher gate + legacy grandfathering | `loop/rules.mjs` | `test/rules.test.mjs` |
| Per-platform metadata, hashtags, title/description rules | `loop/platform-meta.mjs`, `loop/platform-rules-2026.json`, `stream/seo.mjs` | `test/platform-meta.test.mjs`, `test/platform-meta-trends.test.mjs`, `test/stream-seo.test.mjs` |
| Learning playbooks (Gamma-Poisson bandit) | `loop/playbook.mjs` | `test/playbook.test.mjs` |
| Cross-platform trend radar, free keyless sources, parsers | `stream/trend-radar.mjs`, snapshot `stream/trends/radar-2026-12-17.json` | `test/trend-radar.test.mjs` |
| Licence-clear footage pool from Wikimedia Commons (HD, CC BY/BY-SA/CC0/PD, attribution) | `stream/commons.mjs` | `test/commons.test.mjs` |
| Trend queue, pool builder, fetch/verify media, thumbnails, publish loop | existing `stream/*`, `loop/*` | existing `test/*` |

## Rules we learn from public algorithm docs

Platform algorithm findings and the source URLs are recorded in
`plans/PLATFORM-ALGORITHM-2026-12.md`. Daily trend sources and the plan are in
`plans/TREND-PLAN-2026-12-17.md`. Edit law is in `plans/VIDEO-STUDIO-LAW.md`.

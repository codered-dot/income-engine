# Reverse-engineered skill patterns — read-only sources (2026-12-17)

Law: `plans/SKILLS-LAW.md`. No skill repo was cloned, downloaded, installed, imported or copied. The executor read only public repo metadata (GitHub API GET, read-only) and applied high-level patterns that are already written in `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md`. All code in `skills/video/*/v1.0.0/` and `os/` is original to this repo.

| Repository | Read-only public description (metadata) | Pattern taken (from the blueprint design, not copied code) | Applied to |
| --- | --- | --- | --- |
| `sickn33/agentic-awesome-skills` | reusable AI agent skills catalog | stable skill IDs + catalog/registry entry with contract and origin | `skills/video/blueprint-registry.json`, all 10 contracts |
| `VoltAgent/awesome-agent-skills` | curated collection of agent skills | skill taxonomy grouped by capability with explicit scope | 10 blueprint skill packages |
| `anthropics/skills` | Public repository for Agent Skills | `SKILL.md` frontmatter + progressive disclosure references | every `SKILL.md`, `references/` links |
| `obra/superpowers` | agentic skills framework & methodology | verification-before-completion; never claim done without proof | `verify.py` exit codes, eval harness |
| `mattpocock/skills` | Skills for Real Engineers | small focused skill boundaries; one bar per skill | 10 separate skill contracts |
| `addyosmani/agent-skills` | production-grade engineering skills | executable checklist + edge-case discipline | `SKILL.md` state machine, tests |
| `affaan-m/ECC` | agent harness optimization, security, memory | fail-closed anti-improvisation, memory anti-patterns, research-first | `os/gates/*`, `memory/GLOBAL_ANTI_PATTERNS.yaml` |
| `ComposioHQ/awesome-claude-skills` | curated skill discovery list | discovery structure and provenance table | this table, `skills/video/README.md` |
| `hesreallyhim/awesome-claude-code` | curated agent workflow resources | explicit workflow/command documentation | gate commands in each `SKILL.md` |
| `coreyhaines31/marketingskills` | marketing skills for agents | platform-native copy and distinct per-platform packaging | `video.platform-packager-5x` |
| `Nutlope/hallmark` | anti-AI-slop design skill | deterministic anti-cliché review | `os/gates/verify_anti_slop.py`, G3 |
| `Graphify-Labs/graphify` | codebase to queryable knowledge graph | typed node/edge relationships across files and fixtures | `blueprint-registry.json`, eval fixture manifest |
| `K-Dense-AI/scientific-agent-skills` | scientific agent skills library | measurement-first verification with explicit numeric thresholds | `os/video_metrics.py`, rubric evidence pointers |

No source file, prompt, skill folder, dataset or package from these repositories is present in this repo. Only the pattern names above are recorded for provenance.

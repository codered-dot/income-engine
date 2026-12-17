# Super-agents VIDEO prompt pack — open implementation questions (2026-12-17)

Master runs this by hand in Google AI Studio. The executor implemented only the
explicit text of `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md` and the supplement
brief. The open items below need a decision from the best model. They do not
answer or replace the separate Q1–Q14 virality prompt pack.

## Provider choice

- Provider: **Google AI Studio** — https://aistudio.google.com/prompts/new_chat
- Account: project Google account (manual sign-in only).
- Model: **Gemini 4 Hydrogen**, thinking level **Extra High (xhigh)**.
- Output length: **1,000,000** (same chat).
- Manual only: paste the prompt yourself. No spend, no botting, no login bypass.

## Context to attach or paste before the prompt

- `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md` (sections A, B1 VIDEO, D).
- `plans/SKILLS-LAW.md` (no downloaded skills; original implementations only).
- `skills/video/blueprint-registry.json`.
- `skills/video/PROVENANCE-REPOS-2026-12-17.md`.
- `os/video_metrics.py`, `os/gates/*`, `os/evals/video/README.md`,
  `os/foley_manifest.json`, `bridge/out/2026-12-17-virality-open-questions-prompt.md`.

## Prompt

=== PROMPT START ===

You are the codered VIDEO architect. The 2026-12-17 super-agent blueprint and
supplement brief were implemented word for word. Seven parameters or source
details were not specified. Answer every question as strict JSON keyed S1..S7
with exact values and file changes. Do not change the standing laws: raw clips
only, no voice-over/narration/music, licence-clear CC BY-SA attribution, 1080p+,
unique moments across Short/Long/runs, per-platform metadata/thumbnails, no
black thumbnails, never delete/replace a published video, codered identity,
never Master's real name, no botting, no spend, legal only, fail closed. Do not
answer Q1–Q14 from the virality briefing; that pack is separate.

S1 — silero-vad source. The blueprint names local open-weights silero-vad (CPU,
$0) for speech_prob, but no model version, file hash, install path or offline
weights source is given, and SKILLS-LAW bans downloading code/prompt packages.
Give the exact approved model artifact (repo/URL, version, sha256) and where it
is stored so the runner needs no download at runtime, or state that the
deterministic spectral/VAD artifact fields in `os/video_metrics.py` are the
approved implementation.

S2 — CC0 foley manifest. `os/foley_manifest.json` lists five in-repo original
synthesized non-musical foley entries (impact_punch, impact_thud,
riser_whoosh, ui_click_tick, hit_marker) as CC0 true. The blueprint requires
"non-musical CC0 foley SFX (risers, impacts, UI clicks, hit-markers)" and "0%
music/vocal tracks verified against CC0 foley manifest". State whether in-repo
original synthesis satisfies the CC0 foley manifest, or give the exact approved
CC0 asset manifest entries (URLs, sha256, attribution) without downloading them
automatically.

S3 — PROVENANCE_REGISTRY.jsonl. Section B1 names the file but gives no record
schema or path. I derived `os/schemas/provenance_registry.schema.json` with
clip_key, capture_sha256 (64 hex), license_basis in [studio_capture, CC-BY,
CC-BY-SA, CC0, publisher_commercial_clearance], license_url, attribution,
creator, evidence_url, registered_at_utc at repo root
`PROVENANCE_REGISTRY.jsonl` (currently empty, fail-closed). Give the
authoritative schema/path and state whether the existing 88 Twitch credited-
highlight clips in `stream/pools/2026-12-17-rob-run.json` are allowed to be
registered under `publisher_commercial_clearance`, or must stay rejected.

S4 — published_ledger.jsonl. Section A8 gives the decisions ledger entry
format; the published ledger entry schema is not given. I derived
`os/schemas/published_ledger_entry.schema.json` and a SHA-chain anchor at
`os/state/ledger-anchor.json` (seq from 1, prev_hash genesis sha256:000..., entry_hash = sha256 of canonical JSON without entry_hash). Give the authoritative
entry schema, hash canonicalization, and how the anchor is updated safely in
git without weakening the no-delete/append-only proof.

S5 — Fixture count and type. Section A5 names 25 raw gameplay clips for video;
Day 6 names 70 golden & adversarial fixtures across all three agents; the
supplement asks for `os/evals/video/` 70 golden + adversarial fixtures. I built
70 golden = 25 clip-evidence JSON fixtures + 39 skill fixtures + 6 rubric
fixtures, plus 20 adversarial injection fixtures. State whether this split is
accepted or give the exact 70-fixture manifest, and whether the 25 clip
fixtures must be real playable video assets committed to the repo (size limit?)
or deterministic JSON telemetry fixtures.

S6 — VMAF command. The blueprint requires VMAF >= 88 but gives no ffmpeg
libvmaf filter command, model version or reference source. State the exact
zero-spend runner command and model file path, or confirm that the fail-closed
measured `vmaf` artifact field in `video.kinetic-edit-assembler` is the approved
proof input.

S7 — Persistent DNS/bot/guard fallback details. For Rumble Studio Drop Bundle
and Odysee STAGED_HUMAN_UPLOAD, state the exact queue file path and record
schema for the 1-tap human publish queue, and whether the existing
`loop/upload-queue.json` is that queue or a new file is required.

Output valid JSON keyed S1..S7, then a short list of files to change.

=== PROMPT END ===

## Steps

1. Open AI Studio, start a new chat, set model and thinking level, output length 1,000,000.
2. Paste the prompt with the context files above.
3. Save the full answer without edits as
   `bridge/out/2026-12-17-super-agents-open-questions-answer.md`.
4. The executor will implement only the explicit answers and re-run the eval harness and tests.

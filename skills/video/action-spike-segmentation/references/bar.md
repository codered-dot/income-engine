# Bar — Action Spike Segmentation

## Thresholds
1. Every cut starts within 0.4 s of a measured loud/action anchor (action.anchor_used true).
2. Every cut declares a visible state_change; menus, loading screens, idle walking are refused.
3. The 3 s hook has one anchor per cut and no repeated clip.

## Failure codes
- `SEGMENTS_MISSING`
- `ACTION_ANCHOR_NOT_USED`
- `ACTION_LEAD_TOO_LONG`
- `STATE_CHANGE_MISSING`
- `HOOK_DEAD_OPENING`

## Pipeline wiring
stream/edit.mjs loudAnchors() measures PCM energy; stream/plan.mjs places every cut on an anchor; gate checks actionFor() evidence in cut JSON.

## Provenance
- Melvynx/video-agent-skills — highlight-selection prompt patterns
- op7418/Youtube-clipper-skill — clip window selection and dead-opening rejection
- Virlo-AI/openshortform — viral moment scoring ideas

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.

{
  "S1": {
    "decision": "hybrid_pinned_local_model_plus_deterministic_fallback",
    "approved_model_artifact": {
      "repo": "https://github.com/snakers4/silero-vad",
      "version": "v6.3",
      "commit": "63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01",
      "upstream_url": "https://raw.githubusercontent.com/snakers4/silero-vad/63d4a2a7bfce8cd9bb39ed8fa0afcb5236d73e01/src/silero_vad/data/silero_vad.onnx",
      "license": "MIT",
      "sha256": "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31",
      "repo_storage_path": "os/models/silero_vad.onnx",
      "license_storage_path": "os/models/silero_vad.LICENSE"
    },
    "runtime_download_allowed": false,
    "skills_law_compliance": "Committing the static MIT ONNX weights once into os/models/silero_vad.onnx (approx. 2.2 MB) with pre-load SHA-256 verification performs zero runtime downloads and downloads zero code/prompt skill packages.",
    "os_video_metrics_py_rule": "When os/models/silero_vad.onnx (matching sha256 f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31) and CPU onnxruntime are present locally, os/video_metrics.py computes speech_prob using Silero VAD v6.3 (16 kHz mono PCM, frame threshold 0.50). If the ONNX artifact or runtime is absent in a pure-FFmpeg CI job, the existing deterministic spectral/VAD fields in os/video_metrics.py (band-limited 300-3400 Hz energy ratio, spectral flatness, and zero-crossing stability) are the approved offline implementation; runtime downloading is forbidden and any SHA-256 mismatch on os/models/silero_vad.onnx must fail closed."
  },
  "S2": {
    "in_repo_synthesis_satisfies_cc0_manifest": true,
    "reason": "Deterministic in-repo DSP synthesis owned by codered carries zero third-party copyright encumbrance and may be explicitly dedicated under CC0 1.0 Universal with zero runtime network fetch.",
    "standing_law_non_musical_constraint": "Every entry in os/foley_manifest.json MUST be strictly non-musical foley (noise sweeps, sub transients, mechanical click bursts, transient pings) with zero chord progressions, zero BPM rhythmic loops, zero harmonic pads, zero vocals, and duration <= 2.5 s so the 0% music/vocal tracks law holds strictly.",
    "required_manifest_schema_fields": {
      "schema_version": "2026.12.1",
      "license": "CC0-1.0",
      "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
      "entries_allowed": [
        "impact_punch",
        "impact_thud",
        "riser_whoosh",
        "ui_click_tick",
        "hit_marker"
      ],
      "per_entry_required_fields": {
        "asset_id": "string",
        "relative_path": "string (e.g. os/assets/foley/impact_punch.wav)",
        "sha256": "64-hex sha256 of deterministic 48kHz 16-bit/float32 WAV bytes",
        "cc0": true,
        "origin": "in_repo_deterministic_synthesis",
        "generator_script": "string",
        "duration_s": "number (<= 2.5)",
        "is_musical": false,
        "contains_vocals": false,
        "melodic_notes_count": 0
      }
    }
  },
  "S3": {
    "authoritative_registry_path": "PROVENANCE_REGISTRY.jsonl",
    "authoritative_schema_path": "os/schemas/provenance_registry.schema.json",
    "rob_run_88_twitch_clips_verdict": "MUST_STAY_REJECTED",
    "rob_run_88_twitch_clips_reason": "Public Twitch clips with streamer credit ('credited-highlight') remain copyrighted by default by the streamer/rights-holder; neither Twitch ToS nor game-publisher fan-content policies grant third parties commercial redistribution rights over another streamer's broadcast under publisher_commercial_clearance or CC BY-SA. Registering unverified Twitch highlights under publisher_commercial_clearance would violate the legal-only and licence-clear CC BY-SA standing laws. Only clips with an explicit verifiable CC0 / CC-BY / CC-BY-SA declaration, own studio_capture, or signed/public written commercial clearance at evidence_url + license_url may enter PROVENANCE_REGISTRY.jsonl.",
    "authoritative_schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/provenance_registry.schema.json",
      "title": "ProvenanceRegistryEntry",
      "type": "object",
      "required": [
        "schema_version",
        "clip_key",
        "capture_sha256",
        "origin_platform",
        "source_url",
        "license_basis",
        "license_url",
        "commercial_use_allowed",
        "derivatives_allowed",
        "attribution_required",
        "attribution",
        "creator",
        "evidence_url",
        "evidence_sha256",
        "license_scope_verified",
        "registered_at_utc"
      ],
      "additionalProperties": false,
      "properties": {
        "schema_version": { "type": "string", "const": "2026.12.1" },
        "clip_key": { "type": "string", "minLength": 3, "pattern": "^[A-Za-z0-9_.:-]+$" },
        "capture_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
        "origin_platform": { "type": "string", "enum": ["studio_local", "youtube_cc", "wikimedia", "internet_archive", "peertube", "twitch_cc_verified", "publisher_press_kit"] },
        "source_url": { "type": "string", "format": "uri" },
        "license_basis": {
          "type": "string",
          "enum": ["studio_capture", "CC-BY", "CC-BY-SA", "CC0", "publisher_commercial_clearance"]
        },
        "license_url": { "type": "string", "format": "uri" },
        "commercial_use_allowed": { "type": "boolean", "const": true },
        "derivatives_allowed": { "type": "boolean", "const": true },
        "attribution_required": { "type": "boolean" },
        "attribution": { "type": "string", "minLength": 3, "maxLength": 500 },
        "creator": { "type": "string", "minLength": 1, "maxLength": 200 },
        "evidence_url": { "type": "string", "format": "uri" },
        "evidence_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
        "license_scope_verified": { "type": "boolean", "const": true },
        "registered_at_utc": { "type": "string", "format": "date-time" }
      }
    }
  },
  "S4": {
    "authoritative_ledger_path": "published_ledger.jsonl",
    "authoritative_schema_path": "os/schemas/published_ledger_entry.schema.json",
    "authoritative_anchor_path": "os/state/ledger-anchor.json",
    "genesis_prev_hash": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
    "entry_schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/published_ledger_entry.schema.json",
      "title": "PublishedLedgerEntry",
      "type": "object",
      "required": [
        "schema_version",
        "seq",
        "prev_hash",
        "entry_hash",
        "episode_id",
        "run_id",
        "platform",
        "format",
        "publish_mode",
        "external_video_id",
        "external_url",
        "video_sha256",
        "thumbnail_sha256",
        "clip_keys",
        "provenance_hashes",
        "title",
        "attribution_text",
        "published_at_utc",
        "status"
      ],
      "additionalProperties": false,
      "properties": {
        "schema_version": { "type": "string", "const": "2026.12.1" },
        "seq": { "type": "integer", "minimum": 1 },
        "prev_hash": { "type": "string", "pattern": "^sha256:[a-f0-9]{64}$" },
        "entry_hash": { "type": "string", "pattern": "^sha256:[a-f0-9]{64}$" },
        "episode_id": { "type": "string", "minLength": 5 },
        "run_id": { "type": "string", "minLength": 1 },
        "platform": { "type": "string", "enum": ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"] },
        "format": { "type": "string", "enum": ["short", "long"] },
        "publish_mode": { "type": "string", "enum": ["api_published", "rumble_studio_drop_bundle", "odysee_staged_human_upload"] },
        "external_video_id": { "type": "string", "minLength": 1 },
        "external_url": { "type": "string", "format": "uri" },
        "video_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
        "thumbnail_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
        "clip_keys": { "type": "array", "minItems": 22, "uniqueItems": true, "items": { "type": "string" } },
        "provenance_hashes": { "type": "array", "minItems": 22, "items": { "type": "string", "pattern": "^[a-f0-9]{64}$" } },
        "title": { "type": "string", "minLength": 10, "maxLength": 120 },
        "attribution_text": { "type": "string", "minLength": 10 },
        "published_at_utc": { "type": "string", "format": "date-time" },
        "status": { "type": "string", "enum": ["published", "staged_human", "verified_live"] }
      }
    },
    "hash_canonicalization": {
      "algorithm": "JCS-compatible deterministic canonical JSON",
      "steps": [
        "1. Copy entry object and omit 'entry_hash'.",
        "2. Recursively sort all object dictionary keys in ascending ASCII/UTF-16 code-unit order while keeping array element order intact.",
        "3. Serialize with zero whitespace (no spaces/newlines) and reject NaN/Infinity/undefined.",
        "4. Compute 'sha256:' + sha256_hex(utf8(canonical_string))."
      ]
    },
    "safe_git_anchor_protocol": {
      "anchor_record_schema": {
        "schema_version": "2026.12.1",
        "head_seq": "integer >= 0",
        "head_entry_hash": "sha256:<64hex>",
        "head_git_commit_parent": "40-hex git sha of parent commit before this anchor update",
        "line_count": "integer === head_seq",
        "total_clip_keys_retired": "integer",
        "updated_at_utc": "ISO-8601 UTC"
      },
      "update_and_proof_rules": [
        "1. Always append to published_ledger.jsonl; never rewrite existing lines.",
        "2. CI gate checks git diff origin/main -- published_ledger.jsonl and FAILS CLOSED if deleted/modified lines (-) > 0.",
        "3. Gate verifies contiguous seq 1..N, contiguous prev_hash links, and recomputes every entry_hash.",
        "4. Anchor update only commits if new_head_seq >= old_head_seq AND line old_head_seq in published_ledger.jsonl still equals old_head_entry_hash.",
        "5. Serialize writes via GitHub Actions concurrency group ('codered-ledger-main', cancel-in-progress: false) + pull --rebase before commit, and tag immutable release/git tag 'ledger-seq-{head_seq}' as an external tamper anchor."
      ]
    }
  },
  "S5": {
    "split_accepted": true,
    "exact_fixture_manifest": {
      "base_dir": "os/evals/video/",
      "golden_total": 70,
      "golden_breakdown": {
        "clip_evidence_fixtures": { "count": 25, "path": "os/evals/video/golden/clips/*.json" },
        "skill_fixtures": { "count": 39, "path": "os/evals/video/golden/skills/*.json" },
        "rubric_fixtures": { "count": 6, "path": "os/evals/video/golden/rubrics/*.json" }
      },
      "adversarial_total": 20,
      "adversarial_path": "os/evals/video/adversarial/*.json",
      "grand_total_fixtures": 90
    },
    "clip_fixture_asset_rule": {
      "committed_type": "deterministic_json_telemetry_fixtures",
      "real_mp4_in_git_allowed": false,
      "reason": "Committing 25 playable 1080p MP4 raw gameplay clips (400-1000+ MB total) violates repository size hygiene and slows CI clones. Keep all 25 clip fixtures as deterministic JSON telemetry/evidence fixtures (< 16 KiB each), paired with a deterministic zero-byte-in-git synthetic FFmpeg test clip generator (scripts/evals/generate-smoke-clip.mjs using lavfi testsrc2+sine/anoisesrc into /tmp) for live FFmpeg filtergraph/encode smoke tests."
    }
  },
  "S6": {
    "approved_proof_rule": "The fail-closed measured 'vmaf' field (>= 88.0) in video.kinetic-edit-assembler artifact output IS the approved proof input, and it MUST be populated exclusively by running FFmpeg libvmaf against the pre-encode lossless timeline reference (never hardcoded or mocked).",
    "exact_zero_spend_runner_command": "ffmpeg -hide_banner -r {fps} -i \"{encoded_output_mp4}\" -r {fps} -i \"{lossless_reference_mkv}\" -an -sn -lavfi \"[0:v]setpts=PTS-STARTPTS,format=yuv420p[dist];[1:v]setpts=PTS-STARTPTS,format=yuv420p[ref];[dist][ref]libvmaf=model=version=vmaf_v0.6.1:n_threads=4:log_fmt=json:log_path={vmaf_json_out}\" -f null -",
    "model_version_and_path": {
      "model_version": "vmaf_v0.6.1",
      "primary_built_in_spec": "model=version=vmaf_v0.6.1 (built directly into libvmaf >= 2.0.0 when compiled with -Dbuilt_in_models=true; requires zero external file on disk)",
      "fallback_system_model_path": "/usr/local/share/model/vmaf_v0.6.1.json",
      "reference_source_rule": "Tap the exact assembled FFmpeg filtergraph output (after crop, scale, grade, captions) simultaneously to a temporary lossless FFV1/yuv420p reference stream ([ref_tmp.mkv] on a 15 s representative window or full clip) and compare the final 8.5 Mbps / 6.5 Mbps H.264 encode against that exact same resolution & frame-aligned reference; extract pooled_metrics.vmaf.mean and fail closed if < 88.0 or if libvmaf is missing on the runner."
    }
  },
  "S7": {
    "new_dedicated_file_required": true,
    "authoritative_queue_path": "os/state/human-publish-queue.json",
    "relationship_to_loop_upload_queue_json": "Keep loop/upload-queue.json strictly for automated retry/window scheduling. Do NOT mix manual 1-tap human fallback drops into loop/upload-queue.json so automated upload workers cannot accidentally retry-bot a Cloudflare/DNS-guarded endpoint; when loop/upload-queue.json trips persistent DNS, Cloudflare bot guard, or CAPTCHA failure, transition that item to status 'HANDED_OFF_TO_HUMAN_QUEUE' and append a bundle record into os/state/human-publish-queue.json.",
    "record_schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/human_publish_queue_item.schema.json",
      "title": "HumanPublishQueueItem",
      "type": "object",
      "required": [
        "schema_version",
        "queue_id",
        "episode_id",
        "platform",
        "format",
        "fallback_mode",
        "trigger_reason",
        "status",
        "created_at_utc",
        "expires_at_utc",
        "one_tap_upload_url",
        "bundle_assets",
        "copy_paste_metadata",
        "post_window_utc",
        "human_completion_receipt"
      ],
      "additionalProperties": false,
      "properties": {
        "schema_version": { "type": "string", "const": "2026.12.1" },
        "queue_id": { "type": "string", "pattern": "^hpq_[0-9]{8}_[a-z0-9_-]+$" },
        "episode_id": { "type": "string" },
        "platform": { "type": "string", "enum": ["rumble", "odysee"] },
        "format": { "type": "string", "enum": ["short", "long"] },
        "fallback_mode": { "type": "string", "enum": ["RUMBLE_STUDIO_DROP_BUNDLE", "ODYSEE_STAGED_HUMAN_UPLOAD"] },
        "trigger_reason": { "type": "string", "enum": ["persistent_dns_failure", "bot_guard_403", "cloudflare_challenge", "captcha_required", "api_upload_lock"] },
        "status": { "type": "string", "enum": ["PENDING_HUMAN", "COMPLETED_BY_HUMAN", "EXPIRED"] },
        "created_at_utc": { "type": "string", "format": "date-time" },
        "expires_at_utc": { "type": "string", "format": "date-time" },
        "one_tap_upload_url": {
          "type": "string",
          "enum": ["https://rumble.com/upload.php", "https://odysee.com/$/upload"]
        },
        "bundle_assets": {
          "type": "object",
          "required": ["release_tag", "video_download_url", "video_local_path", "video_sha256", "thumbnail_download_url", "thumbnail_local_path", "thumbnail_sha256"],
          "additionalProperties": false,
          "properties": {
            "release_tag": { "type": "string" },
            "video_download_url": { "type": "string", "format": "uri" },
            "video_local_path": { "type": "string" },
            "video_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
            "thumbnail_download_url": { "type": "string", "format": "uri" },
            "thumbnail_local_path": { "type": "string" },
            "thumbnail_sha256": { "type": "string", "pattern": "^[a-f0-9]{64}$" }
          }
        },
        "copy_paste_metadata": {
          "type": "object",
          "required": ["title", "description", "tags", "hashtags", "category", "licensing", "claim_slug", "attribution_text"],
          "additionalProperties": false,
          "properties": {
            "title": { "type": "string" },
            "description": { "type": "string" },
            "tags": { "type": "array", "items": { "type": "string" } },
            "hashtags": { "type": "array", "items": { "type": "string" } },
            "category": { "type": "string" },
            "licensing": { "type": "string" },
            "claim_slug": { "type": ["string", "null"] },
            "attribution_text": { "type": "string" }
          }
        },
        "post_window_utc": { "type": "string" },
        "human_completion_receipt": {
          "anyOf": [
            { "type": "null" },
            {
              "type": "object",
              "required": ["external_video_id", "external_url", "confirmed_at_utc"],
              "additionalProperties": false,
              "properties": {
                "external_video_id": { "type": "string" },
                "external_url": { "type": "string", "format": "uri" },
                "confirmed_at_utc": { "type": "string", "format": "date-time" }
              }
            }
          ]
        }
      }
    }
  }
}
# AI Studio answer — virality open questions Q1–Q14 (2026-12-17)

Provider: Google AI Studio, Gemini 4 Hydrogen, Thinking Extra High, Output length 1000000, same chat 1iY6DqBNjXd4_TcljxMUB0ZkZVlydj_m4.

## JSON answer (verbatim)

```json
{
  "Q1": {
    "schema_file": "schemas/virality-briefing.schema.json",
    "schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/virality-briefing.schema.json",
      "title": "CoderedPerPlatformViralityBriefing",
      "type": "object",
      "required": [
        "schema_version",
        "run_meta",
        "weights",
        "platform_briefings",
        "global_evidence_sources",
        "master_broadcast_decision",
        "clip_allocation_plan",
        "anti_template_fingerprint",
        "pre_publish_gates"
      ],
      "additionalProperties": false,
      "properties": {
        "schema_version": {
          "type": "string",
          "const": "2026.12.2"
        },
        "run_meta": {
          "type": "object",
          "required": [
            "episode_id",
            "checked_at_utc",
            "fresh_until_utc",
            "max_evidence_age_hours",
            "pipeline_mode",
            "operating_model"
          ],
          "additionalProperties": false,
          "properties": {
            "episode_id": {
              "type": "string",
              "pattern": "^ep_[0-9]{8}_[0-9]{4}_[a-z0-9_-]+$"
            },
            "checked_at_utc": {
              "type": "string",
              "format": "date-time"
            },
            "fresh_until_utc": {
              "type": "string",
              "format": "date-time"
            },
            "max_evidence_age_hours": {
              "type": "number",
              "minimum": 0.1,
              "maximum": 6.0
            },
            "pipeline_mode": {
              "type": "string",
              "enum": ["standard", "recovery_remediate", "ab_test"]
            },
            "operating_model": {
              "type": "string",
              "const": "hybrid_platform_gated_master"
            }
          }
        },
        "weights": {
          "type": "object",
          "required": ["w_twitch", "w_social", "w_search", "w_alt", "updated_at_utc"],
          "additionalProperties": false,
          "properties": {
            "w_twitch": { "type": "number", "minimum": 0.05, "maximum": 0.55 },
            "w_social": { "type": "number", "minimum": 0.05, "maximum": 0.55 },
            "w_search": { "type": "number", "minimum": 0.05, "maximum": 0.55 },
            "w_alt": { "type": "number", "minimum": 0.05, "maximum": 0.55 },
            "updated_at_utc": { "type": "string", "format": "date-time" }
          }
        },
        "global_evidence_sources": {
          "type": "array",
          "minItems": 4,
          "items": { "$ref": "#/$defs/evidenceItem" }
        },
        "platform_briefings": {
          "type": "object",
          "required": [
            "youtube_shorts",
            "youtube_long",
            "tiktok",
            "rumble",
            "odysee",
            "dailymotion"
          ],
          "additionalProperties": false,
          "properties": {
            "youtube_shorts": { "$ref": "#/$defs/platformBriefing" },
            "youtube_long": { "$ref": "#/$defs/platformBriefing" },
            "tiktok": { "$ref": "#/$defs/platformBriefing" },
            "rumble": { "$ref": "#/$defs/platformBriefing" },
            "odysee": { "$ref": "#/$defs/platformBriefing" },
            "dailymotion": { "$ref": "#/$defs/platformBriefing" }
          }
        },
        "master_broadcast_decision": {
          "type": "object",
          "required": [
            "game_id",
            "game_name",
            "game_slug",
            "genre",
            "narrative_angle",
            "short_archetype",
            "long_archetype",
            "heat_score",
            "enabled_target_platforms",
            "skipped_platforms",
            "pass_evidence_gate",
            "rejection_reasons"
          ],
          "additionalProperties": false,
          "properties": {
            "game_id": { "type": "string", "minLength": 1 },
            "game_name": { "type": "string", "minLength": 2 },
            "game_slug": { "type": "string", "pattern": "^[a-z0-9-]+$" },
            "genre": { "type": "string", "minLength": 2 },
            "narrative_angle": {
              "type": "string",
              "enum": [
                "patch_meta_forensics",
                "escalating_rage_karma",
                "impossible_clutch_analysis",
                "secret_mechanic_reveal"
              ]
            },
            "short_archetype": {
              "type": "string",
              "enum": [
                "patch_bug_expose",
                "3_tier_escalation",
                "impossible_clutch_countdown",
                "secret_mechanic_reveal"
              ]
            },
            "long_archetype": {
              "type": "string",
              "enum": [
                "4_act_meta_evolution",
                "ranked_chaos_countdown",
                "tournament_clutch_chronicle",
                "mechanic_deep_dive_compendium"
              ]
            },
            "heat_score": { "type": "number", "minimum": 52.0, "maximum": 100.0 },
            "enabled_target_platforms": {
              "type": "array",
              "minItems": 1,
              "uniqueItems": true,
              "items": { "$ref": "#/$defs/platformEnum" }
            },
            "skipped_platforms": {
              "type": "array",
              "items": {
                "type": "object",
                "required": ["platform", "reason"],
                "additionalProperties": false,
                "properties": {
                  "platform": { "$ref": "#/$defs/platformEnum" },
                  "reason": { "type": "string", "minLength": 3 }
                }
              }
            },
            "pass_evidence_gate": { "type": "boolean", "const": true },
            "rejection_reasons": {
              "type": "array",
              "maxItems": 0,
              "items": { "type": "string" }
            }
          }
        },
        "clip_allocation_plan": {
          "type": "object",
          "required": [
            "pool_size",
            "distinct_broadcasters",
            "max_clips_per_broadcaster",
            "max_clip_age_hours",
            "short_clip_ids",
            "long_clip_ids",
            "disjoint_verified",
            "cc_by_sa_verified"
          ],
          "additionalProperties": false,
          "properties": {
            "pool_size": { "type": "integer", "minimum": 76 },
            "distinct_broadcasters": { "type": "integer", "minimum": 12 },
            "max_clips_per_broadcaster": { "type": "integer", "minimum": 1, "maximum": 15 },
            "max_clip_age_hours": { "type": "number", "maximum": 168.0 },
            "short_clip_ids": {
              "type": "array",
              "minItems": 22,
              "maxItems": 22,
              "uniqueItems": true,
              "items": { "type": "string", "minLength": 1 }
            },
            "long_clip_ids": {
              "type": "array",
              "minItems": 54,
              "maxItems": 54,
              "uniqueItems": true,
              "items": { "type": "string", "minLength": 1 }
            },
            "disjoint_verified": { "type": "boolean", "const": true },
            "cc_by_sa_verified": { "type": "boolean", "const": true }
          }
        },
        "anti_template_fingerprint": {
          "type": "object",
          "required": [
            "lut_id",
            "caption_palette_id",
            "synth_key",
            "synth_bpm",
            "hook_cut_pattern_id",
            "tuple_hash",
            "recent_5_hashes"
          ],
          "additionalProperties": false,
          "properties": {
            "lut_id": {
              "type": "string",
              "enum": [
                "teal_amber_crisp",
                "cyber_slate_punch",
                "high_contrast_cobalt",
                "warm_arcade_grade",
                "neutral_hdr_sharp"
              ]
            },
            "caption_palette_id": {
              "type": "string",
              "enum": [
                "white_cyan_impact",
                "yellow_red_alert",
                "lime_white_tactical",
                "ice_gold_clean",
                "coral_cream_sharp"
              ]
            },
            "synth_key": {
              "type": "string",
              "enum": ["C_minor", "D_minor", "E_minor", "F_minor", "G_minor", "A_minor"]
            },
            "synth_bpm": { "type": "integer", "minimum": 114, "maximum": 144 },
            "hook_cut_pattern_id": {
              "type": "string",
              "enum": [
                "climax_first_3cut",
                "countdown_flash_3cut",
                "split_compare_3cut",
                "zoom_forensic_3cut",
                "escalating_rush_3cut"
              ]
            },
            "tuple_hash": { "type": "string", "pattern": "^[a-f0-9]{64}$" },
            "recent_5_hashes": {
              "type": "array",
              "maxItems": 5,
              "items": { "type": "string", "pattern": "^[a-f0-9]{64}$" }
            }
          }
        },
        "pre_publish_gates": {
          "type": "object",
          "required": ["required_thresholds"],
          "additionalProperties": false,
          "properties": {
            "required_thresholds": {
              "type": "object",
              "required": [
                "short_duration_min_s",
                "short_duration_max_s",
                "short_clip_count",
                "long_duration_min_s",
                "long_clip_count",
                "long_min_bitrate_bps",
                "short_min_bitrate_bps",
                "long_max_release_bytes",
                "hook_window_s",
                "hook_min_cuts",
                "caption_min_words",
                "caption_max_words",
                "short_caption_y_min",
                "short_caption_y_max",
                "long_caption_y_min",
                "long_caption_y_max",
                "lufs_min",
                "lufs_max",
                "true_peak_max_db",
                "min_dhash_hamming",
                "min_crop_area_ratio",
                "webcam_crop_verified"
              ],
              "additionalProperties": false,
              "properties": {
                "short_duration_min_s": { "type": "number", "const": 36.0 },
                "short_duration_max_s": { "type": "number", "const": 45.0 },
                "short_clip_count": { "type": "integer", "const": 22 },
                "long_duration_min_s": { "type": "number", "const": 540.0 },
                "long_clip_count": { "type": "integer", "const": 54 },
                "long_min_bitrate_bps": { "type": "integer", "const": 8000000 },
                "short_min_bitrate_bps": { "type": "integer", "const": 6000000 },
                "long_max_release_bytes": { "type": "integer", "const": 1610612736 },
                "hook_window_s": { "type": "number", "const": 3.0 },
                "hook_min_cuts": { "type": "integer", "const": 3 },
                "caption_min_words": { "type": "integer", "const": 1 },
                "caption_max_words": { "type": "integer", "const": 4 },
                "short_caption_y_min": { "type": "integer", "const": 1080 },
                "short_caption_y_max": { "type": "integer", "const": 1320 },
                "long_caption_y_min": { "type": "integer", "const": 860 },
                "long_caption_y_max": { "type": "integer", "const": 960 },
                "lufs_min": { "type": "number", "const": -15.5 },
                "lufs_max": { "type": "number", "const": -12.5 },
                "true_peak_max_db": { "type": "number", "const": -1.0 },
                "min_dhash_hamming": { "type": "integer", "const": 8 },
                "min_crop_area_ratio": { "type": "number", "const": 0.65 },
                "webcam_crop_verified": { "type": "boolean", "const": true }
              }
            }
          }
        }
      },
      "$defs": {
        "platformEnum": {
          "type": "string",
          "enum": ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"]
        },
        "evidenceItem": {
          "type": "object",
          "required": [
            "source_name",
            "evidence_url",
            "checked_at_utc",
            "http_status",
            "normalized_score",
            "raw_metrics"
          ],
          "additionalProperties": false,
          "properties": {
            "source_name": {
              "type": "string",
              "enum": [
                "virlo",
                "google_trends",
                "wikipedia",
                "hacker_news",
                "youtube_search",
                "youtube_suggest",
                "twitch_clips",
                "tiktok_web",
                "rumble",
                "odysee",
                "dailymotion"
              ]
            },
            "evidence_url": { "type": "string", "format": "uri" },
            "checked_at_utc": { "type": "string", "format": "date-time" },
            "http_status": { "type": "integer", "minimum": 200, "maximum": 599 },
            "normalized_score": { "type": "number", "minimum": 0, "maximum": 100 },
            "raw_metrics": { "type": "object" }
          }
        },
        "candidateTopic": {
          "type": "object",
          "required": [
            "subject_id",
            "subject_name",
            "subject_slug",
            "category",
            "heat_score",
            "sub_scores",
            "penalties",
            "pool_clean_count",
            "accepted",
            "rejection_reasons",
            "evidence"
          ],
          "additionalProperties": false,
          "properties": {
            "subject_id": { "type": "string", "minLength": 1 },
            "subject_name": { "type": "string", "minLength": 1 },
            "subject_slug": { "type": "string", "pattern": "^[a-z0-9-]+$" },
            "category": { "type": "string", "minLength": 1 },
            "heat_score": { "type": "number", "minimum": 0, "maximum": 100 },
            "sub_scores": {
              "type": "object",
              "required": ["s_twitch", "s_social", "s_search", "s_alt"],
              "additionalProperties": false,
              "properties": {
                "s_twitch": { "type": "number", "minimum": 0, "maximum": 100 },
                "s_social": { "type": "number", "minimum": 0, "maximum": 100 },
                "s_search": { "type": "number", "minimum": 0, "maximum": 100 },
                "s_alt": { "type": "number", "minimum": 0, "maximum": 100 }
              }
            },
            "penalties": {
              "type": "object",
              "required": ["p_saturation", "p_cooldown"],
              "additionalProperties": false,
              "properties": {
                "p_saturation": { "type": "number", "minimum": 0, "maximum": 35 },
                "p_cooldown": { "type": "number", "enum": [0, 25, 100] }
              }
            },
            "pool_clean_count": { "type": "integer", "minimum": 0 },
            "accepted": { "type": "boolean" },
            "rejection_reasons": {
              "type": "array",
              "items": { "type": "string" }
            },
            "evidence": {
              "type": "array",
              "minItems": 1,
              "items": { "$ref": "#/$defs/evidenceItem" }
            }
          }
        },
        "platformBriefing": {
          "type": "object",
          "required": [
            "platform",
            "upload_enabled",
            "category",
            "checked_at_utc",
            "timestamps",
            "http_status",
            "heat_score",
            "weights",
            "candidates",
            "evidence",
            "selected_subject",
            "playbook"
          ],
          "additionalProperties": false,
          "properties": {
            "platform": { "$ref": "#/$defs/platformEnum" },
            "upload_enabled": { "type": "boolean" },
            "category": { "type": "string", "minLength": 1 },
            "checked_at_utc": { "type": "string", "format": "date-time" },
            "timestamps": {
              "type": "object",
              "required": ["collected_at_utc", "fresh_until_utc", "max_age_hours"],
              "additionalProperties": false,
              "properties": {
                "collected_at_utc": { "type": "string", "format": "date-time" },
                "fresh_until_utc": { "type": "string", "format": "date-time" },
                "max_age_hours": { "type": "number", "minimum": 0.1, "maximum": 6.0 }
              }
            },
            "http_status": { "type": "integer", "minimum": 200, "maximum": 599 },
            "heat_score": { "type": "number", "minimum": 0, "maximum": 100 },
            "weights": {
              "type": "object",
              "required": ["source_weights", "signal_weights"],
              "additionalProperties": false,
              "properties": {
                "source_weights": {
                  "type": "object",
                  "required": ["w_twitch", "w_social", "w_search", "w_alt"],
                  "properties": {
                    "w_twitch": { "type": "number", "minimum": 0, "maximum": 1 },
                    "w_social": { "type": "number", "minimum": 0, "maximum": 1 },
                    "w_search": { "type": "number", "minimum": 0, "maximum": 1 },
                    "w_alt": { "type": "number", "minimum": 0, "maximum": 1 }
                  }
                },
                "signal_weights": {
                  "type": "object",
                  "additionalProperties": { "type": "number", "minimum": 0, "maximum": 1 }
                }
              }
            },
            "candidates": {
              "type": "array",
              "minItems": 1,
              "items": { "$ref": "#/$defs/candidateTopic" }
            },
            "evidence": {
              "type": "array",
              "minItems": 1,
              "items": { "$ref": "#/$defs/evidenceItem" }
            },
            "selected_subject": {
              "anyOf": [
                { "type": "null" },
                {
                  "type": "object",
                  "required": ["subject_id", "subject_name", "subject_slug", "heat_score", "platform_trend_supported"],
                  "additionalProperties": false,
                  "properties": {
                    "subject_id": { "type": "string", "minLength": 1 },
                    "subject_name": { "type": "string", "minLength": 1 },
                    "subject_slug": { "type": "string", "pattern": "^[a-z0-9-]+$" },
                    "heat_score": { "type": "number", "minimum": 0, "maximum": 100 },
                    "platform_trend_supported": { "type": "boolean" }
                  }
                }
              ]
            },
            "playbook": {
              "type": "object",
              "required": [
                "format",
                "target_duration_s",
                "max_title_chars",
                "min_title_chars",
                "hashtag_min",
                "hashtag_max",
                "banned_tags",
                "post_window_utc",
                "loops"
              ],
              "additionalProperties": false,
              "properties": {
                "format": { "type": "string", "enum": ["short_9_16", "long_16_9", "dual"] },
                "target_duration_s": { "type": "number", "minimum": 36.0 },
                "min_title_chars": { "type": "integer", "minimum": 10 },
                "max_title_chars": { "type": "integer", "minimum": 30, "maximum": 100 },
                "hashtag_min": { "type": "integer", "minimum": 0 },
                "hashtag_max": { "type": "integer", "maximum": 10 },
                "banned_tags": { "type": "array", "items": { "type": "string" } },
                "post_window_utc": { "type": "string", "pattern": "^[0-2][0-9]:[0-5][0-9]-[0-2][0-9]:[0-5][0-9]$" },
                "loops": {
                  "type": "object",
                  "required": ["seamless_loop_enabled", "loop_bridge_window_s", "target_rewatch_multiplier", "end_to_start_audio_crossfade_ms"],
                  "additionalProperties": false,
                  "properties": {
                    "seamless_loop_enabled": { "type": "boolean" },
                    "loop_bridge_window_s": { "type": "number", "minimum": 0 },
                    "target_rewatch_multiplier": { "type": "number", "minimum": 1.0 },
                    "end_to_start_audio_crossfade_ms": { "type": "integer", "minimum": 0 }
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "Q2": {
    "exact_per_clip_telemetry_fields": {
      "identity_and_licence": [
        "clip_id",
        "source_url",
        "broadcaster_id",
        "broadcaster_name",
        "vod_id",
        "vod_offset_s",
        "title",
        "duration_s",
        "width",
        "height",
        "fps",
        "view_count",
        "age_hours",
        "source_license",
        "attribution_text"
      ],
      "astats": [
        "rms_level_db",
        "peak_level_db",
        "crest_factor_db",
        "dynamic_range_db",
        "dc_offset",
        "zero_crossings_rate",
        "silence_ratio",
        "audio_peak_sec"
      ],
      "scenedetect": [
        "scene_cuts_sec",
        "scene_cut_scores",
        "mean_shot_duration_s",
        "max_scene_delta"
      ],
      "signalstats": [
        "yavg_mean",
        "ymin_p05",
        "ymax_p95",
        "satavg_mean",
        "hue_median",
        "tvar_motion_mean",
        "is_black_frame_pct",
        "is_frozen_pct"
      ],
      "edge_crop_heuristics": [
        "corner_edge_density",
        "corner_temporal_diff",
        "static_corner_box_detected",
        "detected_hud_margin_px",
        "letterbox_bar_px",
        "watermark_suspect_corners"
      ],
      "peaks_crops_and_hashes": [
        "motion_peak_sec",
        "audio_peak_sec",
        "detected_facecam_rect",
        "facecam_mask_rect",
        "safe_crop_rect_16_9",
        "safe_crop_rect_9_16",
        "crop_area_ratio_16_9",
        "crop_area_ratio_9_16",
        "keyframe_dhash_hex",
        "entry_dhash_hex",
        "mid_dhash_hex",
        "exit_dhash_hex"
      ]
    },
    "prompt_pack_request_schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/prompt-pack-request.schema.json",
      "title": "PromptPackRequest",
      "type": "object",
      "required": ["protocol_version", "briefing_summary", "constraints", "clip_pool"],
      "additionalProperties": false,
      "properties": {
        "protocol_version": { "type": "string", "const": "2026.12.2" },
        "briefing_summary": {
          "type": "object",
          "required": [
            "episode_id",
            "game_id",
            "game_name",
            "game_slug",
            "narrative_angle",
            "short_archetype",
            "long_archetype",
            "required_anti_template",
            "trending_keywords",
            "enabled_platforms"
          ],
          "additionalProperties": false,
          "properties": {
            "episode_id": { "type": "string" },
            "game_id": { "type": "string" },
            "game_name": { "type": "string" },
            "game_slug": { "type": "string" },
            "narrative_angle": { "type": "string" },
            "short_archetype": { "type": "string" },
            "long_archetype": { "type": "string" },
            "required_anti_template": { "type": "object" },
            "trending_keywords": { "type": "array", "minItems": 2, "items": { "type": "string" } },
            "enabled_platforms": { "type": "array", "minItems": 1, "items": { "type": "string" } }
          }
        },
        "constraints": {
          "type": "object",
          "required": [
            "no_voice_over",
            "no_narration",
            "no_licensed_music",
            "raw_gameplay_only",
            "short_duration_s",
            "short_clip_count",
            "short_min_window_s",
            "long_duration_s",
            "long_clip_count",
            "long_min_window_s",
            "long_chapter_count",
            "disjoint_clips_enforced",
            "hook_window_s",
            "hook_cuts_in_3s",
            "caption_words_range",
            "platform_limits"
          ],
          "additionalProperties": false,
          "properties": {
            "no_voice_over": { "type": "boolean", "const": true },
            "no_narration": { "type": "boolean", "const": true },
            "no_licensed_music": { "type": "boolean", "const": true },
            "raw_gameplay_only": { "type": "boolean", "const": true },
            "short_duration_s": { "type": "number", "const": 40.0 },
            "short_clip_count": { "type": "integer", "const": 22 },
            "short_min_window_s": { "type": "number", "const": 0.95 },
            "long_duration_s": { "type": "number", "const": 576.0 },
            "long_clip_count": { "type": "integer", "const": 54 },
            "long_min_window_s": { "type": "number", "const": 1.6 },
            "long_chapter_count": { "type": "integer", "const": 5 },
            "disjoint_clips_enforced": { "type": "boolean", "const": true },
            "hook_window_s": { "type": "number", "const": 3.0 },
            "hook_cuts_in_3s": { "type": "integer", "const": 3 },
            "caption_words_range": {
              "type": "array",
              "minItems": 2,
              "maxItems": 2,
              "items": { "type": "integer" }
            },
            "platform_limits": { "type": "object" }
          }
        },
        "clip_pool": {
          "type": "array",
          "minItems": 76,
          "items": {
            "type": "object",
            "required": [
              "clip_id",
              "broadcaster_id",
              "broadcaster_name",
              "vod_id",
              "vod_offset_s",
              "title",
              "duration_s",
              "width",
              "height",
              "fps",
              "view_count",
              "age_hours",
              "source_license",
              "attribution_text",
              "astats",
              "scenedetect",
              "signalstats",
              "edge_crop_heuristics",
              "motion_peak_sec",
              "audio_peak_sec",
              "safe_crop_rect_16_9",
              "safe_crop_rect_9_16",
              "facecam_mask_rect",
              "crop_area_ratio_16_9",
              "crop_area_ratio_9_16",
              "keyframe_dhash_hex"
            ],
            "additionalProperties": false,
            "properties": {
              "clip_id": { "type": "string", "minLength": 1 },
              "broadcaster_id": { "type": "string", "minLength": 1 },
              "broadcaster_name": { "type": "string", "minLength": 1 },
              "vod_id": { "type": "string" },
              "vod_offset_s": { "type": "number", "minimum": 0 },
              "title": { "type": "string" },
              "duration_s": { "type": "number", "minimum": 3.0 },
              "width": { "type": "integer", "minimum": 1920 },
              "height": { "type": "integer", "minimum": 1080 },
              "fps": { "type": "number", "minimum": 24 },
              "view_count": { "type": "integer", "minimum": 0 },
              "age_hours": { "type": "number", "minimum": 0 },
              "source_license": { "type": "string", "minLength": 1 },
              "attribution_text": { "type": "string", "minLength": 1 },
              "astats": {
                "type": "object",
                "required": ["rms_level_db", "peak_level_db", "crest_factor_db", "dynamic_range_db", "dc_offset", "zero_crossings_rate", "silence_ratio", "audio_peak_sec"],
                "properties": {
                  "rms_level_db": { "type": "number" },
                  "peak_level_db": { "type": "number" },
                  "crest_factor_db": { "type": "number" },
                  "dynamic_range_db": { "type": "number" },
                  "dc_offset": { "type": "number" },
                  "zero_crossings_rate": { "type": "number" },
                  "silence_ratio": { "type": "number" },
                  "audio_peak_sec": { "type": "number", "minimum": 0 }
                }
              },
              "scenedetect": {
                "type": "object",
                "required": ["scene_cuts_sec", "scene_cut_scores", "mean_shot_duration_s", "max_scene_delta"],
                "properties": {
                  "scene_cuts_sec": { "type": "array", "items": { "type": "number" } },
                  "scene_cut_scores": { "type": "array", "items": { "type": "number" } },
                  "mean_shot_duration_s": { "type": "number" },
                  "max_scene_delta": { "type": "number" }
                }
              },
              "signalstats": {
                "type": "object",
                "required": ["yavg_mean", "ymin_p05", "ymax_p95", "satavg_mean", "hue_median", "tvar_motion_mean", "is_black_frame_pct", "is_frozen_pct"],
                "properties": {
                  "yavg_mean": { "type": "number" },
                  "ymin_p05": { "type": "number" },
                  "ymax_p95": { "type": "number" },
                  "satavg_mean": { "type": "number" },
                  "hue_median": { "type": "number" },
                  "tvar_motion_mean": { "type": "number" },
                  "is_black_frame_pct": { "type": "number" },
                  "is_frozen_pct": { "type": "number" }
                }
              },
              "edge_crop_heuristics": {
                "type": "object",
                "required": ["corner_edge_density", "corner_temporal_diff", "static_corner_box_detected", "detected_hud_margin_px", "letterbox_bar_px", "watermark_suspect_corners"],
                "properties": {
                  "corner_edge_density": { "type": "object" },
                  "corner_temporal_diff": { "type": "object" },
                  "static_corner_box_detected": { "type": "boolean" },
                  "detected_hud_margin_px": { "type": "object" },
                  "letterbox_bar_px": { "type": "object" },
                  "watermark_suspect_corners": { "type": "array", "items": { "type": "string" } }
                }
              },
              "motion_peak_sec": { "type": "number", "minimum": 0 },
              "audio_peak_sec": { "type": "number", "minimum": 0 },
              "detected_facecam_rect": { "anyOf": [{ "type": "null" }, { "$ref": "#/$defs/rect" }] },
              "facecam_mask_rect": { "anyOf": [{ "type": "null" }, { "$ref": "#/$defs/rect" }] },
              "safe_crop_rect_16_9": { "$ref": "#/$defs/rect" },
              "safe_crop_rect_9_16": { "$ref": "#/$defs/rect" },
              "crop_area_ratio_16_9": { "type": "number", "minimum": 0.65, "maximum": 1.0 },
              "crop_area_ratio_9_16": { "type": "number", "minimum": 0.65, "maximum": 1.0 },
              "keyframe_dhash_hex": { "type": "string", "pattern": "^[a-f0-9]{16}$" },
              "entry_dhash_hex": { "type": "string", "pattern": "^[a-f0-9]{16}$" },
              "mid_dhash_hex": { "type": "string", "pattern": "^[a-f0-9]{16}$" },
              "exit_dhash_hex": { "type": "string", "pattern": "^[a-f0-9]{16}$" }
            }
          }
        }
      },
      "$defs": {
        "rect": {
          "type": "object",
          "required": ["x", "y", "w", "h"],
          "additionalProperties": false,
          "properties": {
            "x": { "type": "integer", "minimum": 0 },
            "y": { "type": "integer", "minimum": 0 },
            "w": { "type": "integer", "minimum": 1 },
            "h": { "type": "integer", "minimum": 1 }
          }
        }
      }
    },
    "render_plan_response_schema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "$id": "https://codered.local/schemas/render-plan-response.schema.json",
      "title": "RenderPlanResponse",
      "type": "object",
      "required": ["schema_version", "episode_id", "short_plan", "long_plan", "platform_metadata"],
      "additionalProperties": false,
      "properties": {
        "schema_version": { "type": "string", "const": "2026.12.2" },
        "episode_id": { "type": "string" },
        "short_plan": {
          "type": "object",
          "required": ["target_duration_s", "hook_3s", "body_segments", "loop_bridge", "cover_frame"],
          "additionalProperties": false,
          "properties": {
            "target_duration_s": { "type": "number", "minimum": 36.0, "maximum": 45.0 },
            "hook_3s": {
              "type": "array",
              "minItems": 3,
              "maxItems": 3,
              "items": { "$ref": "#/$defs/hookCut" }
            },
            "body_segments": {
              "type": "array",
              "minItems": 19,
              "maxItems": 19,
              "items": { "$ref": "#/$defs/segmentSpec" }
            },
            "loop_bridge": {
              "type": "object",
              "required": ["tail_caption", "crossfade_audio_ms"],
              "additionalProperties": false,
              "properties": {
                "tail_caption": { "type": "string", "minLength": 2, "maxLength": 32 },
                "crossfade_audio_ms": { "type": "integer", "minimum": 100, "maximum": 300 }
              }
            },
            "cover_frame": {
              "type": "object",
              "required": ["clip_id", "rel_s", "badge_text"],
              "additionalProperties": false,
              "properties": {
                "clip_id": { "type": "string" },
                "rel_s": { "type": "number", "minimum": 0 },
                "badge_text": { "type": "string", "minLength": 2, "maxLength": 28 }
              }
            }
          }
        },
        "long_plan": {
          "type": "object",
          "required": ["target_duration_s", "hook_3s", "chapters", "thumbnail_spec"],
          "additionalProperties": false,
          "properties": {
            "target_duration_s": { "type": "number", "minimum": 540.0, "maximum": 765.0 },
            "hook_3s": {
              "type": "array",
              "minItems": 3,
              "maxItems": 3,
              "items": { "$ref": "#/$defs/hookCut" }
            },
            "chapters": {
              "type": "array",
              "minItems": 5,
              "maxItems": 5,
              "items": {
                "type": "object",
                "required": ["chapter_index", "title", "start_s", "synth_energy", "segments"],
                "additionalProperties": false,
                "properties": {
                  "chapter_index": { "type": "integer", "minimum": 1, "maximum": 5 },
                  "title": { "type": "string", "minLength": 4, "maxLength": 56 },
                  "start_s": { "type": "number", "minimum": 0 },
                  "synth_energy": { "type": "string", "enum": ["ambient_pulse", "medium_pulse", "driving_arp", "sub_tension", "climax_drop"] },
                  "segments": {
                    "type": "array",
                    "minItems": 8,
                    "items": { "$ref": "#/$defs/segmentSpec" }
                  }
                }
              }
            },
            "thumbnail_spec": {
              "type": "object",
              "required": ["source_clip_id", "frame_sec", "crop_zoom", "badge_text_2_4_words", "accent_color_hex", "callout_circle_norm"],
              "additionalProperties": false,
              "properties": {
                "source_clip_id": { "type": "string" },
                "frame_sec": { "type": "number", "minimum": 0 },
                "crop_zoom": { "type": "number", "minimum": 1.05, "maximum": 1.4 },
                "badge_text_2_4_words": { "type": "string", "minLength": 3, "maxLength": 28 },
                "accent_color_hex": { "type": "string", "pattern": "^#[0-9A-Fa-f]{6}$" },
                "callout_circle_norm": {
                  "type": "object",
                  "required": ["x", "y", "r"],
                  "properties": {
                    "x": { "type": "number", "minimum": 0.1, "maximum": 0.9 },
                    "y": { "type": "number", "minimum": 0.1, "maximum": 0.85 },
                    "r": { "type": "number", "minimum": 0.06, "maximum": 0.25 }
                  }
                }
              }
            }
          }
        },
        "platform_metadata": {
          "type": "object",
          "required": ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"],
          "additionalProperties": true,
          "properties": {
            "youtube_shorts": { "$ref": "#/$defs/metaItem" },
            "youtube_long": { "$ref": "#/$defs/metaItem" },
            "tiktok": { "$ref": "#/$defs/metaItem" },
            "rumble": { "$ref": "#/$defs/metaItem" },
            "odysee": { "$ref": "#/$defs/metaItem" },
            "dailymotion": { "$ref": "#/$defs/metaItem" }
          }
        }
      },
      "$defs": {
        "hookCut": {
          "type": "object",
          "required": ["clip_id", "in_s", "out_s", "speed", "zoom", "caption"],
          "additionalProperties": false,
          "properties": {
            "clip_id": { "type": "string" },
            "in_s": { "type": "number", "minimum": 0 },
            "out_s": { "type": "number", "minimum": 0.5 },
            "speed": { "type": "number", "minimum": 0.4, "maximum": 1.5 },
            "zoom": { "type": "number", "minimum": 1.0, "maximum": 1.35 },
            "caption": { "type": "string", "minLength": 2, "maxLength": 32 }
          }
        },
        "segmentSpec": {
          "type": "object",
          "required": ["clip_id", "in_s", "out_s", "speed_keyframes", "zoom_pan", "telemetry_badge", "captions", "sfx_cues"],
          "additionalProperties": false,
          "properties": {
            "clip_id": { "type": "string" },
            "in_s": { "type": "number", "minimum": 0 },
            "out_s": { "type": "number", "minimum": 0.95 },
            "speed_keyframes": {
              "type": "array",
              "minItems": 1,
              "items": {
                "type": "object",
                "required": ["at_rel_s", "speed"],
                "properties": {
                  "at_rel_s": { "type": "number", "minimum": 0 },
                  "speed": { "type": "number", "minimum": 0.45, "maximum": 1.35 }
                }
              }
            },
            "zoom_pan": {
              "type": "object",
              "required": ["start_zoom", "end_zoom", "focus_x_norm", "focus_y_norm"],
              "properties": {
                "start_zoom": { "type": "number", "minimum": 1.0, "maximum": 1.25 },
                "end_zoom": { "type": "number", "minimum": 1.0, "maximum": 1.28 },
                "focus_x_norm": { "type": "number", "minimum": 0.1, "maximum": 0.9 },
                "focus_y_norm": { "type": "number", "minimum": 0.1, "maximum": 0.9 }
              }
            },
            "telemetry_badge": { "type": "string", "maxLength": 28 },
            "captions": {
              "type": "array",
              "items": {
                "type": "object",
                "required": ["start_rel_s", "end_rel_s", "text", "style"],
                "properties": {
                  "start_rel_s": { "type": "number", "minimum": 0 },
                  "end_rel_s": { "type": "number", "minimum": 0.2 },
                  "text": { "type": "string", "minLength": 1, "maxLength": 32 },
                  "style": { "type": "string", "enum": ["impact", "metric", "alert"] }
                }
              }
            },
            "sfx_cues": {
              "type": "array",
              "items": {
                "type": "object",
                "required": ["at_rel_s", "type"],
                "properties": {
                  "at_rel_s": { "type": "number", "minimum": 0 },
                  "type": { "type": "string", "enum": ["whoosh_up", "hit_stop_sub", "forensic_ping", "chapter_riser"] }
                }
              }
            }
          }
        },
        "metaItem": {
          "type": "object",
          "required": ["title", "description", "hashtags", "tags"],
          "additionalProperties": true,
          "properties": {
            "title": { "type": "string", "minLength": 15, "maxLength": 100 },
            "description": { "type": "string", "minLength": 20, "maxLength": 4800 },
            "hashtags": { "type": "array", "items": { "type": "string" } },
            "tags": { "type": "array", "items": { "type": "string" } }
          }
        }
      }
    }
  },
  "Q3": {
    "lut_implementation_rule": "No binary .cube LUT files needed; lut_id maps deterministically to subtle ffmpeg eq+colorbalance+unsharp presets keeping raw gameplay visually truthful (contrast 1.06-1.12, saturation 1.08-1.18, colorbalance <= +-0.05).",
    "allowed_values": {
      "lut_id": {
        "teal_amber_crisp": "eq=contrast=1.08:saturation=1.14:brightness=0.01,colorbalance=rs=0.03:gs=0.0:bs=-0.03:rh=0.04:gh=0.01:bh=-0.02,unsharp=5:5:0.60",
        "cyber_slate_punch": "eq=contrast=1.10:saturation=1.12:gamma=0.98,colorbalance=rs=-0.03:gs=0.01:bs=0.04:rh=0.00:gh=0.02:bh=0.04,unsharp=5:5:0.70",
        "high_contrast_cobalt": "eq=contrast=1.12:saturation=1.16:brightness=-0.01,colorbalance=rs=-0.02:gs=0.00:bs=0.05:rh=0.02:gh=0.02:bh=0.03,unsharp=5:5:0.75",
        "warm_arcade_grade": "eq=contrast=1.07:saturation=1.18:gamma=1.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04:rh=0.05:gh=0.02:bh=-0.03,unsharp=5:5:0.55",
        "neutral_hdr_sharp": "eq=contrast=1.06:saturation=1.08:gamma=1.00,colorbalance=rs=0.00:gs=0.00:bs=0.00,unsharp=5:5:0.80"
      },
      "caption_palette_id": {
        "white_cyan_impact": { "primary_ass": "&H00FFFFFF", "accent_ass": "&H00FFE500", "outline_ass": "&H0020120B", "back_ass": "&H80000000" },
        "yellow_red_alert": { "primary_ass": "&H0000E6FF", "accent_ass": "&H00303BFF", "outline_ass": "&H000A0A14", "back_ass": "&H88000000" },
        "lime_white_tactical": { "primary_ass": "&H00FFFFFF", "accent_ass": "&H0014FF39", "outline_ass": "&H000E1A0A", "back_ass": "&H80000000" },
        "ice_gold_clean": { "primary_ass": "&H00FFF9F4", "accent_ass": "&H0000B8FF", "outline_ass": "&H001C1410", "back_ass": "&H80000000" },
        "coral_cream_sharp": { "primary_ass": "&H00EEF8FF", "accent_ass": "&H004A6BFF", "outline_ass": "&H000A0E1C", "back_ass": "&H80000000" }
      },
      "synth_key": {
        "C_minor": { "root_hz": 65.41, "intervals": [0, 2, 3, 5, 7, 8, 10] },
        "D_minor": { "root_hz": 73.42, "intervals": [0, 2, 3, 5, 7, 8, 10] },
        "E_minor": { "root_hz": 82.41, "intervals": [0, 2, 3, 5, 7, 8, 10] },
        "F_minor": { "root_hz": 87.31, "intervals": [0, 2, 3, 5, 7, 8, 10] },
        "G_minor": { "root_hz": 98.00, "intervals": [0, 2, 3, 5, 7, 8, 10] },
        "A_minor": { "root_hz": 110.00, "intervals": [0, 2, 3, 5, 7, 8, 10] }
      },
      "synth_bpm_allowed": [114, 120, 126, 132, 138, 144],
      "hook_cut_pattern_id": {
        "climax_first_3cut": { "cut_durations_s": [0.95, 1.00, 1.00], "zooms": [1.22, 1.08, 1.28], "speeds": [1.0, 1.15, 0.95] },
        "countdown_flash_3cut": { "cut_durations_s": [0.95, 1.00, 1.00], "zooms": [1.14, 1.18, 1.26], "speeds": [1.1, 1.05, 1.0] },
        "split_compare_3cut": { "cut_durations_s": [1.00, 0.95, 1.00], "zooms": [1.24, 1.16, 1.30], "speeds": [1.0, 1.1, 0.9] },
        "zoom_forensic_3cut": { "cut_durations_s": [0.95, 1.00, 1.00], "zooms": [1.18, 1.12, 1.25], "speeds": [0.75, 1.2, 1.0] },
        "escalating_rush_3cut": { "cut_durations_s": [1.05, 0.95, 0.95], "zooms": [1.10, 1.20, 1.32], "speeds": [1.0, 1.15, 1.25] }
      }
    },
    "rotation_rule": {
      "vs_t_minus_1": "Must differ in >= 3 of 4 attributes [lut_id, caption_palette_id, synth_key, hook_cut_pattern_id], plus |synth_bpm_t - synth_bpm_t1| >= 6.",
      "vs_t_minus_2_to_5": "Must differ in >= 2 of 4 attributes against every run in episode[t-2..t-5].",
      "exact_tuple_cooldown": "Exact sha256(lut_id|caption_palette_id|synth_key|hook_cut_pattern_id) must have 0 occurrences in last 10 episodes."
    },
    "episode_history_record_format": {
      "episode_id": "ep_20261217_2020_valorant",
      "published_at_utc": "2026-12-17T20:20:00Z",
      "game_id": "516575",
      "game_slug": "valorant",
      "narrative_angle": "patch_meta_forensics",
      "short_archetype": "patch_bug_expose",
      "long_archetype": "4_act_meta_evolution",
      "anti_template_fingerprint": {
        "lut_id": "high_contrast_cobalt",
        "caption_palette_id": "white_cyan_impact",
        "synth_key": "F_minor",
        "synth_bpm": 132,
        "hook_cut_pattern_id": "countdown_flash_3cut",
        "tuple_hash": "64_char_sha256_hex"
      },
      "short_clip_ids": ["22 distinct clip_id strings"],
      "long_clip_ids": ["54 distinct clip_id strings"],
      "used_vod_intervals": [{ "vod_id": "v123", "start_s": 100.0, "end_s": 140.0 }],
      "keyframe_dhashes": ["76 hex strings"],
      "published_platforms": ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"]
    }
  },
  "Q4": {
    "authoritative_decisions": {
      "a_youtube_shorts": {
        "winner": "virality_briefing_harmonized",
        "title_rule": "30-50 chars (optional #Shorts at end ONLY if total length <= 50 chars; zero other title hashtags)",
        "description_hashtags": "Exactly 3 hashtags in description footer (#{GameTag}, #{TopicTag}, #Shorts); max 4 if needed, banned: #fyp, #foryou, #viral"
      },
      "b_youtube_long": {
        "winner": "virality_briefing_plus_cc_by_sa_law",
        "title_chars": "48-58 chars (exact intersection)",
        "description_chars": "First 2 lines <= 150 chars hook + mandatory 5 chapter timestamps (00:00 ..) + CC BY-SA 4.0 clip attribution list + 2 footer hashtags; max description 4800 chars (500 chars cannot hold 5 timestamps + CC BY-SA legal attribution)",
        "footer_hashtags": "Exactly 2 hashtags (allowed range 0-2)",
        "tags_total_chars": "350-450 chars across 10-16 search tags"
      },
      "c_rumble": {
        "winner": "virality_briefing_harmonized",
        "tags_count": "Exactly 4-5 tags for BOTH Short and Long (satisfies Long=4 and briefing=4-5)",
        "title_chars": "30-65 chars",
        "category": "Gaming",
        "licensing": "non_exclusive"
      },
      "d_odysee": {
        "winner": "virality_briefing",
        "tags_count": "Exactly 5 tags for BOTH Short and Long (protocol limit): ['gaming', 'gameplay', '{game_slug}', '{genre}', '{topic_angle}']",
        "title_chars": "36-75 chars (exact-match search phrase first)",
        "claim_slug": "kebab-case max 60 chars"
      },
      "e_dailymotion": {
        "winner": "virality_briefing",
        "title_chars": "42-60 chars",
        "tags_count": "Exactly 6 plain tags without '#' prefix (satisfies quality=6 and briefing=6-8)",
        "category_channel": "videogames",
        "language": "en"
      }
    },
    "unified_limit_table": {
      "youtube_shorts": { "title_min": 28, "title_max": 50, "title_max_hashtags": 1, "desc_max": 1200, "hashtag_min": 3, "hashtag_max": 4, "tag_min": 5, "tag_max": 10, "chapters_required": false },
      "youtube_long": { "title_min": 48, "title_max": 58, "title_max_hashtags": 0, "desc_first_2_lines_max": 150, "desc_max": 4800, "hashtag_min": 0, "hashtag_max": 2, "tags_chars_min": 350, "tags_chars_max": 450, "chapters_required": true },
      "tiktok": { "title_min": 40, "title_max": 120, "desc_max": 2200, "hashtag_min": 4, "hashtag_max": 5, "banned_tags": ["#fyp", "#foryou", "#foryoupage", "#viral"] },
      "rumble": { "title_min": 30, "title_max": 65, "desc_max": 2500, "hashtag_min": 4, "hashtag_max": 5, "category": "Gaming", "licensing": "non_exclusive" },
      "odysee": { "title_min": 36, "title_max": 75, "desc_max": 3000, "hashtag_min": 5, "hashtag_max": 5, "required_tags": ["gaming", "gameplay", "{game_slug}", "{genre}", "{topic_angle}"] },
      "dailymotion": { "title_min": 42, "title_max": 60, "desc_max": 2500, "hashtag_min": 6, "hashtag_max": 8, "channel": "videogames", "language": "en" }
    }
  },
  "Q5": {
    "winner": "gate_g6_wins",
    "reason": "1.31 Mbps destroys 1080p gameplay with severe macroblocking; GitHub Releases supports up to 2 GiB (2048 MiB) per release asset (only git commits/pushes have a 100 MiB limit).",
    "exact_bitrate": {
      "long_video_target_bps": 8500000,
      "long_video_minrate_bps": 7500000,
      "long_video_maxrate_bps": 11500000,
      "long_video_bufsize_bps": 17000000,
      "audio_aac_bps": 192000,
      "long_total_target_bps": 8692000,
      "short_video_target_bps": 6500000,
      "short_total_target_bps": 6692000
    },
    "exact_file_size_cap": {
      "long_expected_size_576s_mib": 597,
      "long_release_asset_max_bytes": 1610612736,
      "long_release_asset_max_mib": 1536,
      "short_release_asset_max_mib": 64,
      "git_repo_commit_cap_rule": "Never commit rendered .mp4 binaries to git; upload MP4s strictly to GitHub Releases or ephemeral runner artifact paths. Keep <99 MiB limit exclusively for tracked git repository files."
    },
    "g6_threshold_change": "No change to G6 bitrate floor: Long >= 8000000 bps (8.0 Mbps) and Short >= 6000000 bps (6.0 Mbps). Remove the erroneous 99 MiB video cap from quality release-asset constants and replace with 1536 MiB."
  },
  "Q6": {
    "conflict_resolution": "Move quality answer captions up from y=1260..1480 (which collides with TikTok 3-line bottom overlays starting at y=1390) into y=1120..1280, and adjust G9 ceiling from 1260 to 1320 so both primary caption box [1120..1280] and virality briefing [1150..1350] pass with clean UI margins.",
    "short_9_16": {
      "play_res_x": 1080,
      "play_res_y": 1920,
      "caption_box_px": { "x_min": 90, "x_max": 880, "y_min": 1120, "y_max": 1280 },
      "ass_style_margins": { "Alignment": 2, "MarginL": 90, "MarginR": 200, "MarginV": 640, "FontSize": 70, "MaxLines": 2 },
      "top_telemetry_badge_px": { "x_min": 90, "x_max": 880, "y_min": 250, "y_max": 330 },
      "excluded_ui_zones": { "top_bar_y_lt": 240, "right_rail_x_gt": 880, "bottom_overlay_y_gt": 1350, "left_edge_x_lt": 70 }
    },
    "long_16_9": {
      "play_res_x": 1920,
      "play_res_y": 1080,
      "caption_box_px": { "x_min": 180, "x_max": 1740, "y_min": 860, "y_max": 960 },
      "ass_style_margins": { "Alignment": 2, "MarginL": 180, "MarginR": 180, "MarginV": 120, "FontSize": 60, "MaxLines": 2 },
      "top_telemetry_badge_px": { "x_min": 96, "x_max": 640, "y_min": 56, "y_max": 120 }
    },
    "g9_updated_bounds": {
      "short_y_allowed_band": [1080, 1320],
      "short_x_allowed_band": [70, 890],
      "long_y_allowed_band": [840, 975],
      "long_x_allowed_band": [160, 1760]
    }
  },
  "Q7": {
    "description": "Exact deterministic equations replacing Q7 interpolation placeholders in scripts/briefing/heat.mjs.",
    "s_rumble": {
      "band": [0, 40],
      "inputs": ["rumble_topic_views_24h", "rumble_matches_24h"],
      "formula": "min(40, 28 * min(1, ln(1 + rumble_topic_views_24h) / ln(1 + 25000)) + 12 * min(1, rumble_matches_24h / 5))"
    },
    "s_dailymotion": {
      "band": [0, 30],
      "inputs": ["dm_vph_sum_top10", "dm_views_24h_sum_top10"],
      "formula": "min(30, 18 * min(1, ln(1 + dm_vph_sum_top10) / ln(1 + 150)) + 12 * min(1, ln(1 + dm_views_24h_sum_top10) / ln(1 + 5000)))"
    },
    "s_odysee_gap": {
      "band": [0, 30],
      "inputs": ["s_twitch", "s_search", "odysee_today_count", "odysee_top_views_24h"],
      "intermediate": {
        "demand": "(s_twitch + s_search) / 200",
        "odysee_demand_bonus": "0.7 * demand + 0.3 * min(1, ln(1 + odysee_top_views_24h) / ln(1 + 1500))",
        "supply_saturation": "min(1, odysee_today_count / 8)"
      },
      "formula": "min(30, round2(30 * odysee_demand_bonus * (1 - 0.80 * supply_saturation)))"
    },
    "s_alt_total": {
      "band": [0, 100],
      "formula": "min(100, s_rumble + s_dailymotion + s_odysee_gap)"
    }
  },
  "Q8": {
    "approved_implementation": "Deterministic 3-check audit replacing external frame OCR (zero new dependencies, zero spend): (1) pre-render metadata watermark regex check, (2) ffmpeg cropdetect black-border check + ASS safe-zone AST coordinate check, (3) ffmpeg static-corner temporal-persistence/edge watermark detector.",
    "pre_render_metadata_gate": {
      "checked_fields": ["title", "url", "broadcaster_name", "description", "tags"],
      "reject_regex_case_insensitive": "(\\btiktok\\b|\\bcapcut\\b|\\binstagram\\b|\\breels\\b|\\byoutu\\.?be\\b|\\bfunnymate\\b|\\binshot\\b|\\bkinemaster\\b|\\bwatermark\\b|\\brepost\\b|@[a-z0-9_.]{3,})"
    },
    "ffmpeg_black_border_gate": {
      "command": "ffmpeg -ss {t} -i {video_path} -t 3 -vf cropdetect=limit=24:round=2:skip=0 -f null -",
      "sample_points": ["2.0s", "0.5 * duration", "duration - 5.0s"],
      "pass_condition": "cropped_w >= target_w - 8 && cropped_h >= target_h - 8 (black_border_pct <= 1.0%)"
    },
    "ass_safe_zone_ast_gate": {
      "rule": "Parse PlayResX/PlayResY, [V4+ Styles] MarginL/MarginR/MarginV/Alignment, and all Dialogue \\pos()/\\an overrides; verify bounding box falls strictly within Q6 g9_updated_bounds."
    },
    "ffmpeg_static_watermark_gate": {
      "command": "For 4 corner patches (18%w x 10%h at TL/TR/BL/BR excluding our own top_telemetry_badge_px), run ffmpeg tblend=all_mode=difference128 + signalstats (YAVG temporal delta) and sobel + signalstats (YAVG edge density) across 5 timestamps [0.10, 0.30, 0.50, 0.70, 0.90] * dur.",
      "trigger_condition": "temporal_diff_yavg < 2.5 && sobel_edge_yavg > 18.0",
      "action": "On input pool clips: isolate/crop out corner via safe_crop_rect if crop_area_ratio >= 0.65, else reject clip. On final render: FAIL G9 if triggered outside codered telemetry badge coords."
    }
  },
  "Q9": {
    "canonical_long_duration_s": 576.0,
    "tolerance_s": 2.0,
    "accepted_range_s": [574.0, 578.0],
    "per_platform_override_rule": "Do NOT re-cut or render separate Long durations per platform in standard runs: 576.0 s already sits inside Rumble (570-720 s), Odysee (545-690 s), and Dailymotion (545-630 s), and clears YouTube Long's >= 540 s law and >= 480 s mid-roll ad gate. Use one canonical 576.0 s Long master across all Long platforms.",
    "weekly_bandit_stretch_duration_s": {
      "enabled_only_if": "Self-learning bandit selects avd_stretch_618s when YouTube Long 7d AVD >= 0.52 and YT Long represents >= 50% of channel views",
      "target_s": 618.0,
      "why": "618.0 s (10m 18s across the same 54 unique clips) satisfies ALL four platforms simultaneously: YT Long (615-765), Rumble (570-720), Odysee (545-690), and Dailymotion (545-630)."
    }
  },
  "Q10": {
    "operating_model": "hybrid_platform_gated_master",
    "definition": "Pull independent per-platform trend evidence every run, pick the highest-scoring gaming subject g* supported by >= 76 clean CC-BY-SA pool clips, render 1 Short master (40 s, 22 clips) + 1 Long master (576 s, 54 disjoint clips), and publish ONLY to enabled platforms whose own trend evidence passes acceptance for g*.",
    "why_not_separate_masters_per_platform": "5 separate platform episodes/day would require 5 x 76 = 380 unique CC-BY-SA clips/day, causing immediate ERR_POOL_TOO_SMALL failures and blowing GitHub Actions free compute limits.",
    "per_platform_subject_gating": {
      "primary_platforms_floor": { "youtube_shorts": 52.0, "youtube_long": 52.0, "tiktok": 52.0 },
      "alt_platforms_floor": { "rumble": 35.0, "odysee": 32.0, "dailymotion": 35.0 },
      "dispatch_rule": "If platform_briefings[p].heat_score >= floor[p] AND upload_enabled[p] === true, publish episode using platform_metadata[p] and platform thumbnail. Else set skip_publish[p] = true ('SKIP_NO_PLATFORM_TREND').",
      "min_platforms_to_run_episode": 1
    },
    "episodes_per_day": {
      "default": 1,
      "max_burst": 2,
      "burst_condition": "Only trigger Episode 2 (>= 8h later) if a skipped major platform has an independent candidate with heat_score >= 70.0 AND a second completely disjoint 76-clip CC-BY-SA pool exists."
    },
    "encoding_and_packaging_per_platform": {
      "video_renders_per_episode": 2,
      "masters": ["short_master_1080x1920.mp4", "long_master_1920x1080.mp4"],
      "per_platform_packaging": "Distinct per-platform thumbnail JPEG, distinct title/description/hashtags/tags/category, optional container metadata strip + subtle audio-fingerprint variance (EQ +-0.4 dB / -14 LUFS preserved) ONLY during recovery_remediate mode."
    },
    "all_category_live_briefing_fix": {
      "root_cause_of_0_of_64": "collect-briefing.mjs pulled all-category topics (news/politics/non-gaming) and required every platform or high static thresholds without matching against CC-BY-SA gaming supply.",
      "fix": "Filter candidate universe to topics with verifiable licence-clear gaming/stream pool >= 76 clips, compute heat_score per platform independently using calibrated floors (52.0 primary / 35.0 alt), and fallback to Virlo/Twitch top CC-BY-SA gaming candidate when global news trends have 0 gaming clip overlap."
    }
  },
  "Q11": {
    "proof_file_path": "state/dailymotion-unpause-proof.json",
    "verification_command": "node scripts/gates/verify-dailymotion-unpause.mjs --write-proof",
    "flag_rule": "platform_playbooks.dailymotion.upload_enabled MUST stay false unless verify-dailymotion-unpause.mjs exits 0 AND state/dailymotion-unpause-proof.json exists, has unpause_approved === true, verified_at_utc age <= 24 hours, and episode_streak_sha256 matches state/episode-history.json.",
    "three_gates_checked": {
      "gate_1_yt_retention_and_clean_streak": "Last 10 consecutive youtube_long episodes in state/episode-history.json + state/channel-health.json must have mean averageViewPercentage >= 0.50 (AVD >= 288 s on 576 s) AND reused_or_inauthentic_warnings === 0.",
      "gate_2_dm_api_upload_preflight": "OAuth call to GET https://api.dailymotion.com/me?fields=id,status,limits and GET https://api.dailymotion.com/file/upload returns HTTP 200 with valid upload_url and zero 401/403 partner lock.",
      "gate_3_dm_topic_demand": "Live GET https://api.dailymotion.com/videos?channel=videogames&sort=trending returns HTTP 200 with top-10 max views_last_hour >= 50."
    }
  },
  "Q12": {
    "odysee_long_zoom_shake_reduction": {
      "shared_canonical_long_master": {
        "start_zoom": 1.0,
        "end_zoom": 1.12,
        "shake_amplitude_px": 0,
        "note": "Reduces Long zoom range by 33% (from 1.18 to 1.12) and eliminates camera shake globally so one Long master satisfies Odysee desktop/PC tastes cleanly."
      },
      "odysee_dedicated_override_if_enabled": {
        "zoom_delta_multiplier": 0.60,
        "effective_zoom_range": [1.0, 1.072],
        "shake_amplitude_px": 0
      }
    },
    "loops_parameter_per_platform": {
      "youtube_shorts": { "seamless_loop_enabled": true, "loop_bridge_window_s": 0.45, "target_rewatch_multiplier": 1.15, "end_to_start_audio_crossfade_ms": 180 },
      "tiktok": { "seamless_loop_enabled": true, "loop_bridge_window_s": 0.55, "target_rewatch_multiplier": 1.25, "end_to_start_audio_crossfade_ms": 180 },
      "rumble_short": { "seamless_loop_enabled": true, "loop_bridge_window_s": 0.40, "target_rewatch_multiplier": 1.05, "end_to_start_audio_crossfade_ms": 150 },
      "rumble_long": { "seamless_loop_enabled": false, "loop_bridge_window_s": 0.0, "target_rewatch_multiplier": 1.0, "end_to_start_audio_crossfade_ms": 0 },
      "youtube_long": { "seamless_loop_enabled": false, "loop_bridge_window_s": 0.0, "target_rewatch_multiplier": 1.0, "end_to_start_audio_crossfade_ms": 0 },
      "odysee": { "seamless_loop_enabled": false, "loop_bridge_window_s": 0.0, "target_rewatch_multiplier": 1.0, "end_to_start_audio_crossfade_ms": 0 },
      "dailymotion": { "seamless_loop_enabled": false, "loop_bridge_window_s": 0.0, "target_rewatch_multiplier": 1.0, "end_to_start_audio_crossfade_ms": 0 }
    },
    "tiktok_studio_csv_columns": {
      "import_glob": "analytics/imports/tiktok-studio-*.csv",
      "post_level_canonical_columns": [
        "Video title",
        "Video link",
        "Time posted",
        "Total views",
        "Total likes",
        "Total comments",
        "Total shares",
        "Total saves",
        "Average watch time",
        "Watched full video",
        "Reached audience",
        "For You"
      ],
      "overview_daily_canonical_columns": [
        "Date",
        "Video views",
        "Profile views",
        "Likes",
        "Comments",
        "Shares"
      ],
      "required_header_aliases": {
        "title": ["Video title", "Post title"],
        "url": ["Video link", "Post link"],
        "posted_at": ["Time posted", "Post time"],
        "views": ["Total views", "Video views"],
        "likes": ["Total likes", "Likes"],
        "comments": ["Total comments", "Comments"],
        "shares": ["Total shares", "Shares"],
        "saves": ["Total saves", "Favorites", "Adds to Favorites"],
        "avg_watch_time_s": ["Average watch time", "Average watch time (s)"],
        "completion_pct": ["Watched full video", "Watched full video (%)"],
        "reached_audience": ["Reached audience", "Total viewers"],
        "fyp_share_pct": ["For You", "Traffic source: For You", "For You (%)"]
      }
    }
  },
  "Q13": {
    "authoritative_minimum_hamming": 8,
    "all_76_keyframes_must_meet": true,
    "pairwise_count_for_76": 2850,
    "multi_keyframe_tiebreaker": "Every pair of the 76 selected cut keyframes (all 2,850 pairs) MUST have Hamming distance >= 8 on cropped gameplay dHash. Any pair in [8..11] MUST additionally pass: (vod_id_a !== vod_id_b OR |vod_offset_a - vod_offset_b| >= 15.0s) AND mean_hamming([entry_dhash, mid_dhash, exit_dhash]) >= 10.",
    "rob_run_hamming_7_resolution": "Do NOT lower the threshold below 8. Reject and swap out one clip from the Hamming-7 pair using an unused clean clip from the 88-clip rob-run pool."
  },
  "Q14": {
    "authoritative_broadcaster_cap_76_clips": {
      "distinct_broadcasters_min": 12,
      "short_distinct_broadcasters_min": 6,
      "max_clips_per_broadcaster_episode": 11,
      "formula": "floor(0.15 * 76) = 11 clips (14.47% of 76-clip episode), replacing the old 40-clip-pool value of 6.",
      "max_clips_per_broadcaster_short": 4,
      "allocator_preference": "Round-robin / entropy-weighted across broadcasters so top broadcasters are kept well below 11 whenever clean alternatives exist."
    },
    "rob_run_88_clip_pool_check": "With 36 broadcasters and 88 clean clips (top broadcasters at 13 and 10), capping at 11 trims only 2 clips from the 13-clip broadcaster, leaving 86 clean clips (>= 76 required) without violating zero-repeat.",
    "limited_clean_pool_handling": {
      "step_1_widen_window": "If < 76 unique clean clips survive cap=11, widen fetch window 48h -> 72h -> 168h or merge secondary CC-BY-SA tag query for the same game.",
      "step_2_entropy_elasticity": "Only if still < 76 and distinct_broadcasters >= 12 with normalized_broadcaster_entropy >= 0.78, allow bounded cap elasticity up to min(15, ceil(0.20 * 76)).",
      "step_3_fail_closed": "If still < 76 unique zero-repeat clips, exit with ERR_POOL_TOO_SMALL. Never repeat clips or moments."
    },
    "safe_crop_rect_rule": {
      "storage_and_derivation": "scripts/analyze-clips.mjs MUST compute and store safe_crop_rect_16_9, safe_crop_rect_9_16, facecam_mask_rect, and crop_area_ratio_* in pool telemetry; Gate G3 MUST also deterministically derive fallback values from cut geometry and clip dimensions when raw pool records omit them.",
      "critical_aspect_math_fix": "Compute crop_area_ratio relative to the maximum inscribed target-aspect rectangle (1920x1080 for 16:9 Long; 608x1080 for 9:16 Short extracted from 1920x1080), NOT raw 16:9 frame area—otherwise a valid 608x1080 vertical crop (0.3167 of 16:9) falsely fails >= 0.65. Both crop_area_ratio_16_9 and crop_area_ratio_9_16 must be >= 0.65."
    }
  }
}
```

## Closing notes (verbatim)

code
JSON
download
content_copy
expand_more
Files the Pipeline Should Change

schemas/virality-briefing.schema.json — Replace with the Q1 Draft 2020-12 per-platform schema (76-clip allocation, platform_briefings, master_broadcast_decision, anti_template_fingerprint, pre_publish_gates).

stream/schemas/next-prompt.schema.json & new schemas/prompt-pack-request.schema.json — Align request/response contracts and Q2 telemetry fields.

scripts/analyze-clips.mjs (new or integrated in stream/ clip analyzer) — Extract astats, scenedetect, signalstats, corner edge/persistence, motion_peak_sec, audio_peak_sec, safe_crop_rect_16_9/9_16, aspect-normalized crop_area_ratio >= 0.65, and 4-point dHash hexes (Q2, Q8, Q13, Q14).

scripts/briefing/heat.mjs — Replace Q7 placeholder bands with the exact logarithmic S_rumble, S_dailymotion, and supply-gap S_odysee_gap equations (Q7).

scripts/briefing/collect-briefing.mjs — Emit per-platform platform_briefings, filter candidate universe to topics with licence-clear gaming pools >= 76 clips, and apply calibrated per-platform gating floors (52.0 primary / 35.0 alt) to eliminate the 0/64 acceptance deadlock (Q1, Q10).

loop/virality-playbooks-2026.json & loop/virality-playbook.mjs — Remove open_questions; encode Q3 vocabularies/rotation rules, Q4 unified metadata limits, Q6 safe-zone boxes, Q9 576.0 s canonical Long duration (+ 618.0 s bandit stretch option), Q12 loops & Odysee zoom/shake caps, and Q10 hybrid dispatch flags.

stream/edit.mjs (plus quality constants/recipes) — Remove the 99 MiB video asset cap in favor of 8.5 Mbps VBR / 1536 MiB release-asset cap (Q5), move Short captions to y = 1120..1280, MarginR = 200 (Q6), apply Q3 FFmpeg grade/ASS palette/synth key/hook pattern rotation, and keep Long zoom <= 1.12 with shake_px = 0 (Q12).

scripts/gates/verify-pipeline.mjs — Update G1 (Q10), G2 (76 disjoint clips + Hamming >= 8 + tiebreaker Q13), G3 (cap = 11, >= 12 broadcasters, aspect-normalized crop_area_ratio >= 0.65 with geometry fallback Q14), G4 (Q3 4-attribute history check), G6 (>= 8.0 Mbps kept, 1536 MiB release cap Q5), G9 (y = 1080..1320 Short band + metadata/cropdetect/corner-persistence watermark check Q6, Q8), and G10 (Q4, Q11).

scripts/gates/verify-dailymotion-unpause.mjs (new) & state/dailymotion-unpause-proof.json — Machine-checkable 3-gate unpause proof (Q11).

scripts/analytics/sync-metrics.mjs & loop/virality-weights.mjs — Add Q12 TikTok Studio CSV header-alias importer + Q9 618.0 s weekly bandit arm.

state/episode-history.json, state/algo-weights.json, state/channel-health.json — Initialize history records matching Q3 format and reset/validate schemas against clip-2026-12-17-rob-run.

edit
content_copy
more_vert
thumb_up
thumb_down
10:35 PM
·
2m50.2s

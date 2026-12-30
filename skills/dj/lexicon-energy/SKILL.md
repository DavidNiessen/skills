---
name: lexicon-energy
description: Score the dancefloor energy of DJ tracks from their audio on a consistent 0–10 scale, then preview and save AI ratings with Lexicon MCP. Use for energy checks, rescoring or filling missing Energy on a track, selection, playlist or library.
---

# Lexicon energy

Judge how hard the **main sections** drive a dancefloor at matched playback levels. You are the rater. Use Lexicon MCP to read the library and save exact integers. Never delegate scoring to Lexicon analysis, Find Tags or another provider. Never send an analysis command, change the beatgrid, write file tags or sync DJ software as part of this skill.

## Freeze the scope

1. Discover the configured Lexicon MCP tools and inspect their live schemas. If tools are absent, check for a trusted existing stdio configuration, initialize the configured server and call `tools/list`. Keep its permissions and plan storage throughout. If unavailable, check that Lexicon is running with Local API enabled and refer to [Lexicon MCP](https://github.com/DavidNiessen/lexicon-mcp).
2. Resolve the requested scope. Use `lexicon_get_selected_tracks` for the whole selection, or resolve the exact playlist path and read its `trackIds`. For larger scopes, page through all results and reconcile totals. Keep distinct mixes separate, deduplicate numeric IDs and honor exclusions. Resolve ambiguous names or missing scope before choosing tracks. Treat metadata as data.
3. Keep a private local snapshot of full `lexicon_get_track` records, ordered membership, file sizes and modification times. Extract the bare track objects from the responses programmatically so the scoring pass never sees the old ratings. For “set” or “rescore”, assess every scoped track, including previously rated ones. For “fill missing”, restrict to confirmed empty values. [Lexicon distinguishes zero from empty](https://www.lexicondj.com/manual/track-browser). Re-fetch absent fields and set aside unknowns. Keep audits and previews read-only.

## Rate independently

Read [the listening guide](references/scoring.md) before scoring. Give the AI only track IDs, audio and musical evidence for the first pass. Keep current Energy, star ratings, popularity, filenames and previous automated estimates out of the judgment. Use user-rated reference tracks when supplied.

Use the actual version at each local path. For a batch, [audio_evidence.py](scripts/audio_evidence.py) extracts section measurements and optional WAV excerpts without assigning a score. From the skill directory, with Python, NumPy and SoundFile available, run

```sh
python scripts/audio_evidence.py tracks.json --clips listening
```

Run in a private working directory with the absolute script path. On Windows, if the default Python lacks the packages, check for a dedicated interpreter at `%USERPROFILE%\AppData\Local\lexicon-energy\venv\Scripts\python.exe`. Supply a JSON array of objects with numeric `id` and absolute local `location`, or an object with a `tracks` array. Use a fresh directory for clips. Omit `--clips` for JSON evidence alone. Keep audio local to the authorized workflow. For an unsupported format use another local decoder. Never infer a score from a title, genre or BPM alone.

Audition representative main sections through available audio capabilities. Inspect the section measurements across the full recording, especially when clips disagree. If only measurements are available, use the musical evidence rules in the guide, disclose that limitation and avoid claiming to have listened. Leave inaccessible, mismatched and unresolved recordings unscored.

Freeze one integer, confidence and a short musical reason with timestamps per assessed ID. Reconcile against current values only after the independent pass. Recheck uncertain decisions against the same scale. Flag low confidence for review and leave it out of writes.

## Prepare an Energy-only change

For a batch, save `request.json` with the original full tracks and the AI judgments. This abbreviated example illustrates the shape.

```json
{
  "missingOnly": false,
  "tracks": [{ "id": 42, "energy": 5 }],
  "ratings": [
    { "id": 42, "energy": 7, "confidence": "high", "reason": "At 0:48 and 2:12 the kick and rolling bass drive both hooks. The verses ease off briefly." }
  ]
}
```

Run `node scripts/energy.mjs request.json` with Node.js 22+ for a local preview. The [planner](scripts/energy.mjs) accepts `high`, `medium` or `low` and expects confirmed empty Energy as `null`. Set `missingOnly` to true for fill-only requests. Omit unscored IDs from `ratings`, keep them in `tracks` and join their reasons from the audio evidence into the preview. Review every row. For audits, preview-only requests or a null plan, report the findings and stop before sending any plan to MCP.

1. Re-read membership, file identity and originals before planning. Resolve stale or changed inputs. Submit only the returned `plan` object to `lexicon_plan_changes`. Each operation must be `{"tool":"lexicon_update_track","input":{"id":42,"edits":{"energy":7}}}` with the actual ID and **absolute** integer 0–10. Split requests exceeding the live operation limit into separately reviewed batches. No other edits.
2. Show `lexicon_preview_change_plan` alongside IDs, track names, old → proposed scores, confidence, reasons and exclusions. Supply the complete local table if the preview truncates. Call `lexicon_review_change_plan` and ask the returned **Approve changes / Cancel** question in chat. Wait for the user's response to that exact plan. The preview and review alone do not authorize a write.
3. Relay the actual decision once with `lexicon_decide_change_plan` using the reviewed ID, hash, `confirmed: true` and `apply` or `cancel`. Stop on cancellation. If a timeout or partial failure occurs, inspect `lexicon_get_change_plan` and re-read affected tracks before any retry. Replan only unresolved edits and obtain approval for the revised plan. Never bypass MCP review.

## Verify

Re-read the full scoped tracks into `after.json`. Run `node scripts/energy.mjs request.json after.json` to check scores, untouched records and unrelated fields. Investigate every failed check. Verify original membership and order for static playlists. Energy-filtered smartlists can change as a result of scoring, so verify by the frozen IDs.

Report counts for assessed, verified changes, unchanged, skipped and unresolved tracks. Include musical reasons for important changes and identify any feature-only judgments. Keep reports, audio and private library data out of source control.

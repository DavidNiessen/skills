# Dancefloor intensity

Use the same 0–10 scale across playlists, genres and batches. Consider how much physical momentum the track sustains in the parts a DJ would play to the floor. A track can be popular, loud, fast, euphoric or easy to dance to at several different intensity levels.

## Anchors

| Energy | What the main sections feel like |
| --- | --- |
| 0 | Atmospheric sound with no discernible rhythmic drive. Silence or a failed decode is unscored. |
| 1 | Very still, with occasional rhythmic gestures. |
| 2 | A light, intermittent pulse with long spaces. |
| 3 | Relaxed swaying groove. The beat sits behind the rest of the music. |
| 4 | Steady, easy warm-up movement with room between accents. |
| 5 | A clear dance groove with moderate weight and regular release. |
| 6 | Firm, active rhythm. Bass and drums keep pulling the floor forward. |
| 7 | Strong, sustained drive with assertive hooks and some breathing room. |
| 8 | Repeated peak-time pressure. Forceful rhythm and layered accents dominate the main passages. |
| 9 | Very intense, persistent physical pressure with little relief during the main passages. |
| 10 | Exceptional, near-continuous maximum drive across multiple main passages. |

Use the closest anchor and compare its neighbors. Do not assign by percentile or stretch a subdued playlist to fill the scale. A club mix can legitimately have 20 tracks around 7. A matching extended edit with only extra DJ intro and outro bars should usually stay close to its radio version. A different drop or arrangement can change the score.

## Listening pass

- Compare at similar perceived loudness. Preserve the level differences between sections of the same recording. Identify at least two separated representative passages when possible. Check the verse or groove, repeated hook or drop and the transitions connecting them. Inspect more audio if the automated examples land on an intro, a one-off fill or a breakdown.
- Listen for the push of the kick and bass together, subdivision and syncopation, weight and articulation of attacks, tension, density, space, and how long the drive lasts. Account for half-time and double-time feel. A heavy sparse rhythm can hit harder than a fast light one.
- Estimate the typical intensity of the substantial, recurring sections. Give more influence to longer and repeated passages. Discount mix-in and mix-out padding, silence and isolated peaks. Count sustained softer verses or long recurring breakdowns when they change the floor's experience. A brief explosive hook alone does not establish an 8.
- Calibrate against user-provided examples or a few independently assessed anchor tracks. Compare close calls across batches and revisit unexplained outliers. Do not use prior Lexicon scores as training labels or a tie-breaker.

## Evidence and uncertainty

The helper measures consecutive 12-second windows. `examples` lists start times in seconds for typical, busy and contrasting excerpts when available. With `--clips`, the corresponding WAVs use names such as `42-typical.wav` and one shared gain per track. Check the timestamps. “Busy” means frequent attacks and may land on a fill. A non-OK result requires investigation or exclusion.

- `relative_db` measures each window against the track's 90th percentile nonzero RMS level. Use it for changes within the track.
- `bass_pct` and `high_pct` estimate power shares in 30–180 Hz and 4–10 kHz. A sustained pad can dominate the low end and mastering affects brightness.
- `attacks_s` and `bass_attacks_s` estimate events per second. `pulse` measures attack repetition over 0.30–1.00 second lags on a 0–1 scale. Even a very gentle pattern can repeat precisely.

Inspect how these signals interact across sections. Do not turn them into a weighted formula for Energy.

When audio playback is available, pass local WAV excerpts to the model's audio input. Playback through speakers alone gives the model no evidence. Keep a note of timestamps and what drove the judgment. For example, “7 — the bass and kick stay locked from 0:48–1:20 and 2:05–2:40, with lighter verses between them.”

- **High** — listening across representative sections and the full-track pattern agree on the anchor.
- **Medium** — the best anchor is defensible, with a neighboring score plausible. For feature-only judgments, require consistent independent evidence across multiple sections and cap confidence here. Identify the measured cues and avoid claims about unheard instruments or vocals.
- **Low** — materially different ratings remain plausible. Seek more representative audio or user examples and hold the edit. If evidence is insufficient to score at all, omit the rating and report the reason.

# Finding the first bar

A grid can hit every kick and still put beat one on beat two. It can also have the correct downbeat phase while its first marker skips an opening bar. Check these independently.

## Locate the musical one

1. Confirm how the current Lexicon marker represents a downbeat and how later markers affect bar counting. Build the actual beat times, including beats before the first marker within the audio. Index the first marker as beat `n = 0` and earlier beats with negative indices. If timing is unstable, resolve any authorized timing issue first. Defer the bar edit if timing remains too uncertain to count reliably.
2. Establish the pulse and meter from repeated patterns. Test plausible half/double tempos and alternative meters. For a confirmed meter of `M` beats per bar, compare all `M` phases by grouping events at `n mod M`, using a nonnegative remainder.
3. Examine separated rhythmic sections. Identify strong arrangement boundaries such as a recurring riff restart, chorus entry, drum return or end of a fill. Compare bass-note and chord changes on the candidate beats, then check kick, snare and percussion accents across bars. Inspect surrounding audio or beat-aligned spectra. A kick on every beat gives little phase evidence. Alternating kicks and snares may leave beats one and three tied. Two measurements of the same bass attack count as one clue.
4. Look for independent evidence converging on one phase across sections. Count back from confirmed boundaries to the intro and forward through the ending. Check whether groups of bars repeat naturally. Allow pickups, syncopation, short edits, missing beats and changing meters. A vocal entrance, first non-silent sample, loudest attack or first drop alone cannot establish bar one.
5. If the phases disagree across an edit, inspect the transition locally. If several phases remain plausible, report the competing evidence and leave the bar unchanged. Distinguish reliable beat timing from unresolved bar placement. Never claim to have listened when using features alone.

## Choose a supported anchor

For a single constant marker at `a` with BPM `b`, a beat at signed index `k` occurs at `a + k * 60 / b`. Choose an **observed** first musical downbeat, or a supported equivalent when preserving the requested phase. Do not automatically reduce every anchor modulo a bar. A pickup or silent lead-in may justify a later first bar.

- **Wrong downbeat phase.** Move by an integer beat count to the established phase. For example, at 120 BPM with the marker at 0.1 s, strong boundaries at indices 1, 33 and 65 and corroborating harmony may support moving to 0.6 s. The beat at 0.1 s remains a pickup.
- **Right phase, wrong first bar.** Move by whole bars only when the intro establishes which bar starts the count and the request covers numbering. At 120 BPM in 4/4, changing 2.1 s to 0.1 s moves the label one bar earlier without changing downbeat phase. If the track is silent until 2.1 s, keep that later downbeat.
- **First downbeat before zero.** Keep the intended phase using the whole-bar normalization in the main skill when supported. Explain any unavoidable difference in numbering. A negative stored marker alone does not establish a musical error.
- **Variable tempo or multiple markers.** Respect each boundary, meter and any phase reset. Trace the beat indices through every segment. Do not add a fixed number of seconds to all markers. If the representation cannot preserve beat times and intended bar phase across boundaries, leave the affected correction for review.

## Verify the change

Compare beat counts and timestamps across the full audio, including the pickup, points just before and after each marker and the last beat. For a bar-only edit all beats must match within serialization precision, with identical BPM, segment timing and supported marker data. For combined edits, compare with the timing-corrected grid before adjusting the bar. Re-evaluate the independent reference events on the final grid. Confirm that the proposed first bar is supported and the expected downbeats fall on beat one. Report the signed move in beats, old/new anchor in seconds, reference events and any numbering change.

The optional [first-bar helper](../scripts/first-bar.mjs) accepts a JSON file containing one full track, the confirmed beats per bar and the signed beat index of the chosen first downbeat. Run this command from the skill directory for the first example above.

```sh
node scripts/first-bar.mjs track.json 4 1
```

It prints a local draft and rejects unsupported inputs. It cannot infer meter, prove the music starts on a given beat, handle multiple markers or edit Lexicon. Use the main skill's full batch validation, MCP preview, exact-plan approval and read-back steps.

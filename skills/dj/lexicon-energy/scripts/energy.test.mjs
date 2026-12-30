import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareEnergy, verifyEnergy } from './energy.mjs';

const track = (id, energy) => ({ id, energy, tempomarkers: [{ startTime: 0, bpm: 120 }], rating: 4 });
const score = (id, energy, confidence = 'high') => ({
  id, energy, confidence, reason: 'Driving bass and sustained percussion in both main sections.'
});
const example = () => ({
  missingOnly: false,
  tracks: [track(1, 4), track(2, 0), track(3, null), track(4, 5), track(5, 6)],
  ratings: [score(1, 8), score(2, 0), score(3, 10, 'medium'), score(4, 8, 'low')]
});

test('one absolute Energy edit per distinct change, with no analyzer or unrelated fields', () => {
  const request = example();
  request.tracks.push(track(1, 4));
  request.ratings.push(score(1, 8));
  request.ratings[2].edits = { rating: 0 };
  const { rows, plan } = prepareEnergy(request);
  assert.deepEqual(rows.map(r => r.status), ['proposed', 'unchanged', 'proposed', 'review', 'unscored']);
  assert.deepEqual(plan.operations, [
    { tool: 'lexicon_update_track', input: { id: 1, edits: { energy: 8 } } },
    { tool: 'lexicon_update_track', input: { id: 3, edits: { energy: 10 } } }
  ]);
});

test('missing-only protects a real zero and distinguishes absent fields from null', () => {
  const request = {
    tracks: [track(1, 0), track(2, null), { id: 3 }],
    ratings: [score(1, 8), score(2, 0), score(3, 7)],
    missingOnly: true
  };
  const { rows, plan } = prepareEnergy(request);
  assert.deepEqual(rows.map(r => r.status), ['preserved', 'proposed', 'unknown prior energy']);
  assert.deepEqual(plan.operations.map(op => op.input), [{ id: 2, edits: { energy: 0 } }]);
  assert.equal(verifyEnergy(request, request.tracks)[2].ok, false);
});

test('empty scope, unchanged scores and low confidence produce no saved-plan arguments', () => {
  assert.equal(prepareEnergy({ ...example(), tracks: [], ratings: [] }).plan, null);
  assert.equal(prepareEnergy({ ...example(), ratings: [score(1, 4), score(4, 8, 'low')] }).plan, null);
});

test('rejects invalid scores, conflicting duplicates, unresolved scope and extra IDs', () => {
  for (const energy of [-1, 11, 6.5, '7', '+1', false, null]) {
    assert.throws(() => prepareEnergy({ ...example(), ratings: [score(1, energy)] }), /Invalid rating/);
  }
  for (const r of [score(1, 8, ''), { ...score(1, 5), reason: ' ' }]) {
    assert.throws(() => prepareEnergy({ ...example(), ratings: [r] }), /Invalid rating/);
  }
  assert.throws(() => prepareEnergy({ ...example(), missingOnly: undefined }), /missingOnly/);
  assert.throws(() => prepareEnergy({ ...example(), ratings: [score(6, 8)] }), /Out-of-scope/);
  assert.throws(() => prepareEnergy({ ...example(), ratings: [score(1, 8), score(1, 9)] }), /Conflicting/);
  assert.throws(() => prepareEnergy({ ...example(), tracks: [track('selected', 4)] }), /numeric/);
});

test('checks unchanged and edited records, even with reordered reads and new timestamps', () => {
  const request = example();
  const after = structuredClone(request.tracks);
  after[0].energy = 8;
  after[0].dateModified = 'later';
  after[2].energy = 10;
  assert.ok(verifyEnergy(request, after.toReversed()).every(check => check.ok));
  assert.equal(prepareEnergy({ ...request, tracks: after }).plan, null);
  after[0].tempomarkers[0].bpm = 121;
  after[1].energy = 1;
  after[2].energy = null;
  const checks = verifyEnergy(request, after);
  assert.deepEqual(checks[0].unexpected, ['tempomarkers']);
  assert.deepEqual(checks.map(r => r.ok), [false, false, false, true, true]);
  assert.throws(() => verifyEnergy(request, after.slice(1)), /scope/);
});

test('allows the MCP operation limit but never silently truncates a larger plan', () => {
  const tracks = Array.from({ length: 1000 }, (_, i) => track(i + 1, 1));
  const ratings = tracks.map(({ id }) => score(id, 8));
  const request = { tracks, ratings, missingOnly: false };
  assert.equal(prepareEnergy(request).plan.operations.length, 1000);
  tracks.push(track(1001, 1));
  ratings.push(score(1001, 8));
  assert.throws(() => prepareEnergy(request), /1000/);
});

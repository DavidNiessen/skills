import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeFirstBar } from './first-bar.mjs';

function track(startTime = 0.1, bpm = 120, duration = 180) {
  return { id: 1, duration, tempomarkers: [{ id: 9, trackId: 1, startTime, bpm, data: { x: 2 } }] };
}

test('reassigning beat one preserves pickup, all later beats and marker data', () => {
  const source = track();
  const result = proposeFirstBar(source, 4, 1);
  assert.deepEqual(result.after, { startTime: 0.6, bpm: 120, data: { x: 2 } });
  assert.equal(result.changesDownbeatPhase, true);
  assert.deepEqual(source, track());
  for (let n = 0; n < 360; n++) {
    assert.ok(Math.abs((result.after.startTime + (n - 1) * 0.5) - (0.1 + n * 0.5)) < 1e-10);
  }
});

test('moving an anchor back one complete bar preserves phase in the supplied meter', () => {
  const result = proposeFirstBar(track(1.5), 3, -3);
  assert.equal(result.after.startTime, 0);
  assert.equal(result.changesDownbeatPhase, false);
});

test('a negative source can move by whole bars and retain fractional tempo', () => {
  const result = proposeFirstBar(track(-0.02, 127.98), 4, 4);
  assert.equal(result.after.bpm, 127.98);
  assert.equal(result.changesDownbeatPhase, false);
  assert.ok(Math.abs(result.after.startTime + 0.02 - 240 / 127.98) < 1e-10);
});

test('a beat exactly at zero remains valid without clamping a genuinely negative one', () => {
  assert.equal(proposeFirstBar(track(1.2, 150), 4, -3).after.startTime, 0);
  assert.throws(() => proposeFirstBar(track(1.1999999, 150), 4, -3));
});

test('declines invalid or unsupported shifts rather than clamping or silently wrapping', () => {
  for (const bad of [0, -1, 0.5, '4', Infinity, NaN]) {
    assert.throws(() => proposeFirstBar(track(), bad, 1));
  }
  for (const bad of [0, -1, 1.5, '1', Infinity, NaN]) {
    assert.throws(() => proposeFirstBar(track(), 4, bad));
  }
  assert.throws(() => proposeFirstBar(track(0, 120, 2), 4, 4));
  assert.equal(proposeFirstBar(track(0, 120, 86401), 4, 172800).after.startTime, 86400);
  assert.throws(() => proposeFirstBar(track(0, 120, 86401), 4, 172801));
  for (const bad of [track(NaN), track(0, 0), track(0, -1), track(0, Infinity),
    { ...track(), id: 2 }, { ...track(), tempomarkers: [] },
    { ...track(), tempomarkers: [track().tempomarkers[0], {}] }]) {
    assert.throws(() => proposeFirstBar(bad, 4, 1));
  }
});

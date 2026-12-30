// Read-only constant-grid arithmetic. The caller establishes the musical evidence.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

// Treat floating point cancellation at an exact boundary as equality.
function ceiling(value) {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) <= 8 * Number.EPSILON * Math.max(1, Math.abs(value))
    ? nearest : Math.ceil(value);
}

export function proposeFirstBar(track, meter, shift) {
  const { id, duration, tempomarkers } = track;
  requireValid(Number.isSafeInteger(id) && id > 0, 'Expected a track ID');
  requireValid(Number.isFinite(duration) && duration > 0, 'Expected duration in seconds');
  requireValid(Number.isSafeInteger(meter) && meter > 0, 'Supply confirmed beats per bar');
  requireValid(Number.isSafeInteger(shift) && shift !== 0, 'Supply a nonzero signed whole-beat shift');
  requireValid(Array.isArray(tempomarkers) && tempomarkers.length === 1,
    'Only single-marker grids are supported');
  const { startTime, bpm, data, trackId } = tempomarkers[0];
  requireValid(trackId === undefined || trackId === id, 'Marker belongs to another track');
  requireValid(data === undefined || (data !== null && typeof data === 'object' && !Array.isArray(data)),
    'Unexpected marker data');
  requireValid(Number.isFinite(startTime) && Number.isFinite(bpm) && bpm > 0,
    'Invalid source marker');
  const period = 60 / bpm;
  // Divide once after scaling. At 150 BPM, 3 * (60 / 150) slightly exceeds 1.2.
  const target = startTime + (shift * 60) / bpm;
  requireValid(target >= 0 && target <= 86400 && target < duration,
    'Chosen beat lies outside the supported anchor range or audio');
  const after = JSON.parse(JSON.stringify({ startTime: target, bpm, data }));

  // With identical periods, matching endpoints and beat counts prove the entire lattice.
  const first = ceiling(-startTime / period);
  const end = ceiling((duration - startTime) / period);
  requireValid(Number.isSafeInteger(first) && Number.isSafeInteger(end) &&
    ceiling(-after.startTime / period) + shift === first &&
    ceiling((duration - after.startTime) / period) + shift === end,
    'Beat coverage changed');
  for (const n of [first, end - 1]) {
    const beforeTime = startTime + n * period;
    const afterTime = after.startTime + (n - shift) * period;
    requireValid(Math.abs(beforeTime - afterTime) < 1e-8, 'Beat timing changed');
  }
  return {
    id, shiftBeats: shift, changesDownbeatPhase: shift % meter !== 0,
    before: tempomarkers[0], after
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [file, meter, shift] = process.argv.slice(2);
    requireValid(process.argv.length === 5,
      'Usage: node first-bar.mjs track.json beats-per-bar signed-beat-shift');
    const track = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    console.log(JSON.stringify(proposeFirstBar(track, Number(meter), Number(shift)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

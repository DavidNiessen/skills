import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const level = n => Number.isInteger(n) && n >= 0 && n <= 10;

function index(records) {
  if (!Array.isArray(records)) throw Error('Expected an array of records');
  const unique = new Map();
  for (const record of records) {
    const id = record.id;
    if (!Number.isSafeInteger(id) || id < 1) throw Error('Expected a positive numeric track ID');
    if (unique.has(id) && !isDeepStrictEqual(unique.get(id), record)) {
      throw Error('Conflicting records for ID ' + id);
    }
    unique.set(id, record);
  }
  return unique;
}

// Join the AI's independent judgments to a frozen scope. No analysis or MCP calls.
export function prepareEnergy(request) {
  const { tracks, ratings, missingOnly } = request;
  if (typeof missingOnly !== 'boolean') throw Error('Choose missingOnly explicitly');
  const inventory = index(tracks), scores = index(ratings);
  for (const [id, r] of scores) {
    if (!inventory.has(id)) throw Error('Out-of-scope rating for ID ' + id);
    if (!level(r.energy) || !['high', 'medium', 'low'].includes(r.confidence) ||
        typeof r.reason !== 'string' || !r.reason.trim()) {
      throw Error('Invalid rating for ID ' + id);
    }
  }
  const rows = [], operations = [];
  for (const [id, { energy: before }] of inventory) {
    const rating = scores.get(id);
    const row = { id, before };
    rows.push(row);
    if (before !== null && !level(before)) {
      row.status = 'unknown prior energy';
    } else if (missingOnly && before !== null) {
      row.status = 'preserved';
    } else if (!rating) {
      row.status = 'unscored';
    } else {
      const { energy, confidence, reason } = rating;
      Object.assign(row, { proposed: energy, confidence, reason });
      if (confidence === 'low') {
        row.status = 'review';
      } else if (before === energy) {
        row.status = 'unchanged';
      } else {
        row.status = 'proposed';
        operations.push({ tool: 'lexicon_update_track', input: { id, edits: { energy } } });
      }
    }
  }
  if (operations.length > 1000) throw Error('Split into plans of at most 1000 operations');
  return { rows, plan: operations.length ? { operations } : null };
}

// Compare full get_track records. Only Energy and the edit timestamp may change.
export function verifyEnergy(request, after) {
  const { rows } = prepareEnergy(request);
  const original = index(request.tracks), saved = index(after);
  if (saved.size !== original.size || rows.some(row => !saved.has(row.id))) {
    throw Error('Read-back scope differs from the original inventory');
  }
  return rows.map(({ id, status, proposed, before }) => {
    const old = original.get(id), current = saved.get(id);
    const expected = status === 'proposed' ? proposed : before;
    const keys = new Set([...Object.keys(old), ...Object.keys(current)]);
    const unexpected = [...keys].filter(k => k !== 'energy' && k !== 'dateModified' &&
      !isDeepStrictEqual(old[k], current[k]));
    const ok = status !== 'unknown prior energy' && current.energy === expected && !unexpected.length;
    return { id, expected, actual: current.energy, unexpected, ok };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const [requestFile, afterFile] = process.argv.slice(2);
  const request = read(requestFile);
  if (afterFile) {
    const after = read(afterFile);
    const checks = verifyEnergy(request, after.tracks ?? after);
    console.log(JSON.stringify(checks, null, 2));
    if (checks.some(check => !check.ok)) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(prepareEnergy(request), null, 2));
  }
}

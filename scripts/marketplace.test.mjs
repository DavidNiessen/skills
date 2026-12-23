import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSkills } from './catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Claude Code marketplace lists every public skill under its top-level category', async () => {
  const marketplace = JSON.parse(await readFile(path.join(root, '.claude-plugin', 'marketplace.json'), 'utf8'));
  const skills = await discoverSkills(path.join(root, 'skills'), 'owner/repo');
  const expected = new Map();
  for (const skill of skills) {
    const segments = skill.path.split('/');
    const plugin = segments.length > 3 ? segments[1] : 'general';
    if (!expected.has(plugin)) expected.set(plugin, []);
    expected.get(plugin).push(`./${segments.slice(0, -1).join('/')}`);
  }
  const actual = new Map(marketplace.plugins.map(plugin => [plugin.name, [...plugin.skills].sort()]));
  for (const plugin of marketplace.plugins) {
    assert.equal(plugin.source, './', `${plugin.name} must use the repository root as its source`);
    assert.equal(plugin.strict, false, `${plugin.name} must set strict: false because it has no plugin.json`);
  }
  assert.deepEqual(
    Object.fromEntries([...actual].sort()),
    Object.fromEntries([...expected].map(([name, paths]) => [name, paths.sort()]).sort()),
    'Update .claude-plugin/marketplace.json: add new skills to their category plugin and remove deleted or internal ones'
  );
});

test('ChatGPT and Codex offer the same category plugins and skills as Claude Code', async () => {
  const readJSON = async file => JSON.parse(await readFile(path.join(root, file), 'utf8'));
  const claude = await readJSON('.claude-plugin/marketplace.json');
  const codex = await readJSON('.agents/plugins/marketplace.json');
  assert.equal(codex.name, claude.name);
  assert.ok(codex.interface.displayName.trim());
  assert.deepEqual(codex.plugins.map(p => p.name).sort(), claude.plugins.map(p => p.name).sort());
  for (const entry of codex.plugins) {
    const directory = `./skills/${entry.name}`;
    assert.deepEqual(entry.source, { source: 'local', path: directory });
    assert.deepEqual(entry.policy, { installation: 'AVAILABLE', authentication: 'ON_INSTALL' });
    const manifest = await readJSON(`${directory}/.codex-plugin/plugin.json`);
    assert.equal(manifest.name, entry.name);
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
    assert.equal(manifest.interface.category, entry.category);
    assert.ok(manifest.interface.shortDescription.length <= 30);
    const expected = claude.plugins.find(p => p.name === entry.name).skills;
    assert.deepEqual(
      manifest.skills.toSorted(), expected.map(skill => skill.replace(directory, '.')).sort(),
      `Update ${directory}/.codex-plugin/plugin.json to match the Claude Code skill paths`
    );
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePrefs, nextTheme, nextMode, applyPrefs, loadPrefs, savePrefs } from '../extension/lib/theme.js';

const fakeRoot = () => { const a = {}; return { a, setAttribute: (k, v) => { a[k] = v; }, removeAttribute: (k) => { delete a[k]; } }; };

test('defaults to the Terminal theme, auto brightness', () => {
  assert.deepEqual(normalizePrefs(null), { theme: 'terminal', mode: 'auto' });
  assert.deepEqual(normalizePrefs({ theme: 'neon', mode: 'blue' }), { theme: 'terminal', mode: 'auto' });
});
test('keeps valid choices', () => {
  assert.deepEqual(normalizePrefs({ theme: 'plain', mode: 'dark' }), { theme: 'plain', mode: 'dark' });
});
test('buttons cycle', () => {
  assert.equal(nextTheme('terminal'), 'plain');
  assert.equal(nextTheme('plain'), 'terminal');
  assert.deepEqual(['auto', 'light', 'dark'].map(nextMode), ['light', 'dark', 'auto']);
});
test('apply sets attributes, auto removes data-mode', () => {
  const r = fakeRoot();
  applyPrefs(r, { theme: 'plain', mode: 'dark' });
  assert.deepEqual(r.a, { 'data-theme': 'plain', 'data-mode': 'dark' });
  applyPrefs(r, { theme: 'plain', mode: 'auto' });
  assert.deepEqual(r.a, { 'data-theme': 'plain' });
});
test('save then load round-trips through local storage', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  await savePrefs({ theme: 'plain', mode: 'light' });
  assert.deepEqual(await loadPrefs(), { theme: 'plain', mode: 'light' });
  assert.equal(JSON.parse(mem.get('resumecho:theme')).theme, 'plain');
  delete globalThis.localStorage;
});

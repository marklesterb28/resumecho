import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OPTIONS, SECTION_IDS, FONTS, normalizeOptions, contrastRatio, checkAccent,
  mergeOptions, effectiveOptions, loadOptions, saveOptions, STORAGE_KEY,
} from '../extension/lib/builder.js';

const memStore = (init = {}) => {
  const data = { ...init };
  return { data, get: async (k, fb = null) => data[k] ?? fb, set: async (k, v) => { data[k] = v; } };
};

test('defaults are valid and stable under normalize', () => {
  assert.deepEqual(normalizeOptions(DEFAULT_OPTIONS), DEFAULT_OPTIONS);
  assert.deepEqual(normalizeOptions(undefined), DEFAULT_OPTIONS);
  assert.deepEqual(normalizeOptions('junk'), DEFAULT_OPTIONS);
  assert.equal(DEFAULT_OPTIONS.pageSize, 'letter');
  assert.ok(FONTS.terminal.stack.includes('Departure Mono'));
});

test('normalize returns a copy, not shared arrays', () => {
  const o = normalizeOptions({});
  o.sections.order.push('x');
  assert.equal(DEFAULT_OPTIONS.sections.order.length, SECTION_IDS.length);
});

test('normalize drops unknown and invalid values', () => {
  const o = normalizeOptions({
    theme: 'Bad Theme!', accent: 'red', font: 'comic', pageSize: 'a3', extra: 1,
    sections: { order: ['work', 'nope', 'work'], hidden: ['skills', 'skills', 'zzz'] },
  });
  assert.equal(o.theme, DEFAULT_OPTIONS.theme);
  assert.equal(o.accent, DEFAULT_OPTIONS.accent);
  assert.equal(o.font, DEFAULT_OPTIONS.font);
  assert.equal(o.pageSize, 'letter');
  assert.equal('extra' in o, false);
  assert.deepEqual(o.sections.hidden, ['skills']);
  assert.equal(o.sections.order[0], 'work');
  assert.equal(o.sections.order.length, SECTION_IDS.length);
  assert.equal(new Set(o.sections.order).size, SECTION_IDS.length);
});

test('normalize keeps valid values and canonicalises hex', () => {
  const o = normalizeOptions({ theme: 'compact', accent: '#ABC', font: 'serif', pageSize: 'a4' });
  assert.equal(o.theme, 'compact');
  assert.equal(o.accent, '#aabbcc');
  assert.equal(o.font, 'serif');
  assert.equal(o.pageSize, 'a4');
});

test('contrast ratio matches WCAG reference values', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.01);
});

test('checkAccent passes dark colours', () => {
  const r = checkAccent('#1f4e79');
  assert.equal(r.pass, true);
  assert.equal(r.fallback, '#1f4e79');
  assert.ok(r.ratio >= 4.5);
});

test('checkAccent fails light colours and suggests a passing fallback', () => {
  const r = checkAccent('#ffd54f');
  assert.equal(r.pass, false);
  assert.notEqual(r.fallback, '#ffd54f');
  assert.ok(contrastRatio(r.fallback, '#ffffff') >= 4.5);
  assert.equal(checkAccent(r.fallback).pass, true);
});

test('checkAccent on invalid input fails with default fallback', () => {
  const r = checkAccent('nope');
  assert.equal(r.pass, false);
  assert.equal(r.fallback, DEFAULT_OPTIONS.accent);
});

test('default accent passes contrast', () => {
  assert.equal(checkAccent(DEFAULT_OPTIONS.accent).pass, true);
});

test('mergeOptions: override wins field by field, global fills the rest', () => {
  const g = normalizeOptions({ theme: 'plain', accent: '#1f4e79', pageSize: 'a4' });
  const m = mergeOptions(g, { accent: '#7a1f1f', sections: { hidden: ['languages'] } });
  assert.equal(m.accent, '#7a1f1f');
  assert.equal(m.pageSize, 'a4');
  assert.deepEqual(m.sections.hidden, ['languages']);
  assert.equal(m.sections.order.length, SECTION_IDS.length);
});

test('mergeOptions: invalid override values fall back to global, not default', () => {
  const g = normalizeOptions({ accent: '#1f4e79' });
  const m = mergeOptions(g, { accent: 'bad', font: 'comic' });
  assert.equal(m.accent, '#1f4e79');
  assert.equal(m.font, g.font);
});

test('mergeOptions: no override returns normalized global', () => {
  const g = normalizeOptions({ font: 'serif' });
  assert.deepEqual(mergeOptions(g, undefined), g);
  assert.deepEqual(mergeOptions(g, null), g);
});

test('effectiveOptions reads version.builder', () => {
  const g = normalizeOptions({});
  assert.equal(effectiveOptions(g, { builder: { pageSize: 'a4' } }).pageSize, 'a4');
  assert.deepEqual(effectiveOptions(g, {}), g);
  assert.deepEqual(effectiveOptions(g, null), g);
});

test('load: empty storage gives defaults; corrupt gives defaults', async () => {
  assert.deepEqual(await loadOptions(memStore()), DEFAULT_OPTIONS);
  assert.deepEqual(await loadOptions(memStore({ [STORAGE_KEY]: 42 })), DEFAULT_OPTIONS);
});

test('save then load round-trips under key "builder"', async () => {
  const s = memStore();
  const saved = await saveOptions(s, { theme: 'plain', accent: '#7a1f1f', pageSize: 'a4', junk: true });
  assert.equal(STORAGE_KEY, 'builder');
  assert.deepEqual(Object.keys(s.data), ['builder']);
  assert.equal('junk' in s.data.builder, false);
  assert.deepEqual(await loadOptions(s), saved);
  assert.equal(saved.pageSize, 'a4');
});

test('load normalizes stale stored data', async () => {
  const s = memStore({ builder: { font: 'gone', accent: '#7a1f1f' } });
  const o = await loadOptions(s);
  assert.equal(o.font, DEFAULT_OPTIONS.font);
  assert.equal(o.accent, '#7a1f1f');
});

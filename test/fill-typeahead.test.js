// Fill engine, typeahead boxes (ticket 02): type, wait for the delayed [role=option] list, pick the
// best match (exact, starts-with, contains), never a "create new" option, give up after a timeout,
// read back, undo. Runs the real fill-core.js in headless Edge or Chrome against
// test/typeahead-fixture.html; skipped when no such browser is installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchBrowser } from '../tools/browser-test.mjs';

const core = readFileSync(new URL('../extension/lib/fill-core.js', import.meta.url), 'utf8');
const fixture = readFileSync(new URL('./typeahead-fixture.html', import.meta.url), 'utf8');
const finders = { school: ['^school'], degree: ['^degree'], skill: ['^skill'] };

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

// Open a fresh fixture page, inject the engine, and run `js` with helpers `ta(id, value, opts)`, `fill`.
async function onPage(js) {
  const page = await browser.open(fixture);
  try {
    await page.run(core);
    return await page.run(`
      const F = ${JSON.stringify(finders)};
      const R = globalThis.ResumechoFill;
      const $ = (id) => document.getElementById(id);
      const quick = { pauseMs: [0, 10], timeoutMs: 1500 };
      const ta = (id, value, opts) => R.fillTypeahead($(id), value, { ...quick, ...opts });
      const f = (fill, value, extra) => ({ key: 'edu:x:' + fill, group: 'Education', label: fill, value, fill, control: 'typeahead', ...extra });
      const fill = (fields, opts) => R.fillFormAsync(fields, F, { typeahead: quick, ...opts });
      ${js}`);
  } finally { await page.close(); }
}
const t = (name, fn) => test(name, async (ctx) => {
  if (!browser) return ctx.skip('no Edge or Chrome installed');
  await fn();
});

t('exact match (case-insensitive) beats an earlier, longer option', async () => {
  const r = await onPage(`
    cfg.options = ['Harvard Business School', 'harvard university', 'Harvard College'];
    const res = await ta('sc', 'Harvard University');
    return { res, v: $('sc').value, clicks: clicks.slice() };`);
  assert.equal(r.res.ok, true);
  assert.equal(r.res.readBackOk, true);
  assert.equal(r.v, 'harvard university');
  assert.deepEqual(r.clicks, ['harvard university']);
});

t('starts-with beats contains', async () => {
  const r = await onPage(`
    cfg.options = ['Royal University of Manila', 'University of Manila Extension'];
    const res = await ta('sc', 'University of Manila');
    return { res, v: $('sc').value };`);
  assert.equal(r.v, 'University of Manila Extension');
  assert.equal(r.res.ok, true);
});

t('contains match is picked when nothing is exact or starts with the value', async () => {
  const r = await onPage(`
    cfg.options = ['Bachelor of Fine Arts', 'Master of Science in Information Technology'];
    const res = await ta('dg', 'Information Technology');
    return { res, v: $('dg').value };`);
  assert.equal(r.res.ok, true);
  assert.equal(r.v, 'Master of Science in Information Technology');
});

t('only the first line of a multi-line option is the name read back', async () => {
  const r = await onPage(`
    cfg.options = ['Ateneo de Manila University\\nQuezon City, Philippines'];
    const res = await ta('sc', 'Ateneo de Manila University');
    return { res, v: $('sc').value };`);
  assert.equal(r.res.ok, true);
  assert.equal(r.res.readBackOk, true);
  assert.equal(r.v, 'Ateneo de Manila University');
});

t('no match: typed text stays, nothing is clicked, field needs the user', async () => {
  const r = await onPage(`
    cfg.options = ['Yale University', 'Stanford University'];
    const res = await ta('sc', 'Harvard');
    return { res, v: $('sc').value, clicks: clicks.slice() };`);
  assert.equal(r.res.ok, false);
  assert.equal(r.res.needsUser, true);
  assert.equal(r.res.reason, "no suggestion matched 'Harvard', pick one by hand");
  assert.equal(r.v, 'Harvard');
  assert.deepEqual(r.clicks, []);
});

t('timeout: no list in time says suggestions did not load, text stays', async () => {
  const r = await onPage(`
    cfg.options = null;
    const t0 = Date.now();
    const res = await ta('sc', 'Harvard', { timeoutMs: 600 });
    return { res, v: $('sc').value, ms: Date.now() - t0 };`);
  assert.equal(r.res.ok, false);
  assert.equal(r.res.needsUser, true);
  assert.match(r.res.reason, /suggestions did not load/);
  assert.equal(r.v, 'Harvard');
  assert.ok(r.ms >= 550 && r.ms < 3000, `waited ${r.ms}ms`);
});

t('a list that arrives late (after 800 ms) is still used', async () => {
  const r = await onPage(`
    cfg.delay = 800; cfg.options = ['Harvard University'];
    const res = await ta('sc', 'Harvard University');
    return { res, v: $('sc').value };`);
  assert.equal(r.res.ok, true);
  assert.equal(r.v, 'Harvard University');
});

t('free-text field: no match is only a note, typed text stays', async () => {
  const r = await onPage(`
    cfg.options = ['Bachelor of Fine Arts'];
    const res = await ta('dg', 'BS Computer Engineering', { freeText: true });
    return { res, v: $('dg').value, clicks: clicks.slice() };`);
  assert.equal(r.res.ok, true);
  assert.match(r.res.note, /no suggestion matched 'BS Computer Engineering'/);
  assert.equal(r.v, 'BS Computer Engineering');
  assert.deepEqual(r.clicks, []);
});

t('free-text field: a list that never loads is a note too', async () => {
  const r = await onPage(`
    cfg.options = null;
    const res = await ta('dg', 'BS Computer Engineering', { freeText: true, timeoutMs: 500 });
    return { res, v: $('dg').value };`);
  assert.equal(r.res.ok, true);
  assert.match(r.res.note, /suggestions did not load/);
  assert.equal(r.v, 'BS Computer Engineering');
});

t('never clicks a "create new" option, even when it is the only one that fits', async () => {
  const r = await onPage(`
    cfg.options = ['Create "Harvard Univ"', 'Add a new school'];
    const res = await ta('sc', 'Harvard Univ');
    return { res, created, clicks: clicks.slice() };`);
  assert.equal(r.res.ok, false);
  assert.equal(r.created, false);
  assert.deepEqual(r.clicks, []);
});

t('clicks only the option: nothing outside the listbox is clicked', async () => {
  const r = await onPage(`
    cfg.options = ['Harvard University'];
    await ta('sc', 'Harvard University');
    return clicks.slice();`);
  assert.deepEqual(r, ['Harvard University']);
});

t('the pause before picking is at least the low end of the given range', async () => {
  const r = await onPage(`
    cfg.delay = 0; cfg.options = ['Harvard University'];
    const t0 = Date.now();
    await ta('sc', 'Harvard University', { pauseMs: [300, 400] });
    return Date.now() - t0;`);
  assert.ok(r >= 290, `picked after only ${r}ms`);
});

t('fillFormAsync: school is picked, degree (free text) falls back to a note, both count as filled', async () => {
  const r = await onPage(`
    cfg.options = ['Harvard University'];
    const res = await fill([f('school', 'Harvard University'), f('degree', 'BS Something')]);
    return { res, sc: $('sc').value, dg: $('dg').value };`);
  assert.equal(r.sc, 'Harvard University');
  assert.equal(r.dg, 'BS Something');
  assert.equal(r.res.ok, true);
  assert.equal(r.res.filled, 2);
});

t('fillFormAsync: a required box with no match is reported as a warning', async () => {
  const r = await onPage(`
    cfg.options = ['Yale University'];
    const res = await fill([f('school', 'Harvard University')]);
    return { res, sc: $('sc').value };`);
  assert.equal(r.sc, 'Harvard University');
  assert.equal(r.res.warn, 1);
  assert.equal(r.res.fields[0].needsUser, true);
  assert.match(r.res.note, /no suggestion matched 'Harvard University'/);
});

t('fillFormAsync: skill (pick required) needs the user on no match', async () => {
  const r = await onPage(`
    cfg.options = ['JavaScript'];
    return await fill([f('skill', 'Rust')]);`);
  assert.equal(r.warn, 1);
});

t('undo clears the box a typeahead filled', async () => {
  const r = await onPage(`
    cfg.options = ['Harvard University'];
    await fill([f('school', 'Harvard University')]);
    const mid = $('sc').value;
    const u = R.undoForm();
    return { mid, after: $('sc').value, u };`);
  assert.equal(r.mid, 'Harvard University');
  assert.equal(r.after, '');
  assert.equal(r.u.ok, true);
});

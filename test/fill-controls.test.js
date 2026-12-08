// Fill engine, non-text controls (ticket 01): native select, checkbox, switch, radio group,
// month/year date pairs, "currently here" hiding the end date, and undo of all of them.
// Runs the real fill-core.js in headless Edge or Chrome against test/controls-fixture.html;
// skipped when no such browser is installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchBrowser } from '../tools/browser-test.mjs';

const core = readFileSync(new URL('../extension/lib/fill-core.js', import.meta.url), 'utf8');
const fixture = readFileSync(new URL('./controls-fixture.html', import.meta.url), 'utf8');
const finders = {
  employmentType: ['^employment type'], locationType: ['^location type'],
  current: ['currently work here'], start: ['^start date'], end: ['^end date'],
  notify: ['notify network'], remote: ['^open to remote'], patent: ['^patent status'], title: ['^job title'],
};

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

// Open a fresh fixture page, inject the engine, and run `js` with helpers `fill(fields)`, `state()`.
async function onPage(js) {
  const page = await browser.open(fixture);
  try {
    await page.run(core);
    return await page.run(`
      const F = ${JSON.stringify(finders)};
      const R = globalThis.ResumechoFill;
      const f = (fill, value, extra) => ({ key: 'role:x:' + fill, group: 'Role', label: fill, value, fill, ...extra });
      const fill = (fields, opts) => R.fillForm(fields, F, opts);
      const $ = (id) => document.getElementById(id);
      const state = () => ({ et: $('et').selectedOptions[0].text, lt: $('lt').selectedOptions[0].text, cw: $('cw').checked,
        sm: $('sm').value, sy: $('sy').value, em: $('em').value, ey: $('ey').value, nn: $('nn').checked,
        sw: $('aria-switch').getAttribute('aria-checked'), ps: [...document.querySelectorAll('[name=ps]')].map((r) => r.checked) });
      ${js}`);
  } finally { await page.close(); }
}
const t = (name, fn) => test(name, async (ctx) => {
  if (!browser) return ctx.skip('no Edge or Chrome installed');
  await fn();
});

t('select: fills by option text, case-insensitive, and the page sees input and change', async () => {
  const r = await onPage(`
    const res = fill([f('employmentType', ' full-time ')]);
    return { res, s: state(), ev: window.events };`);
  assert.equal(r.res.ok, true);
  assert.equal(r.s.et, 'Full-time');
  assert.ok(r.ev.includes('input:et') && r.ev.includes('change:et'));
});

t('select: also matches by option value', async () => {
  const r = await onPage(`fill([f('employmentType', 'pt')]); return state();`);
  assert.equal(r.et, 'Part-time');
});

t('select: no matching option leaves it unchanged and lists the real options', async () => {
  const r = await onPage(`
    const res = fill([f('employmentType', 'Astronaut'), f('locationType', 'Remote')]);
    return { res, s: state() };`);
  assert.equal(r.s.et, 'Please select');
  assert.equal(r.s.lt, 'Remote'); // the other field still fills
  const bad = r.res.fields.find((x) => !x.ok);
  assert.match(bad.note, /no option matches 'Astronaut'/);
  assert.match(bad.note, /Full-time/);
  assert.equal(r.res.warn, 1);
});

t('checkbox: clicks only when the state differs, reports the final state', async () => {
  const r = await onPage(`
    const same = fill([f('current', 'true')]);           // already ticked: no click
    const clicksAfterSame = window.clicks.length;
    const off = fill([f('current', 'false')]);
    return { same, clicksAfterSame, off, s: state(), clicks: window.clicks };`);
  assert.equal(r.clicksAfterSame, 0);
  assert.equal(r.same.unchanged, 1);
  assert.equal(r.s.cw, false);
  assert.deepEqual(r.clicks, ['cw']);
  assert.match(r.off.fields[0].note, /unticked/i);
});

t('switch: input role=switch and aria-checked switch both follow the wanted state', async () => {
  const r = await onPage(`
    const res = fill([f('remote', 'true')]);
    return { res, s: state() };`);
  assert.equal(r.s.sw, 'true');
  assert.match(r.res.fields[0].note, /ticked|on/i);
});

t('Notify network is never touched, even when a field asks for it', async () => {
  const r = await onPage(`
    const res = fill([f('notify', 'true'), f('employmentType', 'Contract')]);
    return { res, s: state(), clicks: window.clicks };`);
  assert.equal(r.s.nn, false);
  assert.ok(!r.clicks.includes('nn'));
  assert.equal(r.s.et, 'Contract');
});

t('radio group: picks by label text; no match changes nothing', async () => {
  const ok = await onPage(`fill([f('patent', 'patent pending')]); return state();`);
  assert.deepEqual(ok.ps, [false, true]);
  const bad = await onPage(`const res = fill([f('patent', 'Patent revoked')]); return { res, s: state() };`);
  assert.deepEqual(bad.s.ps, [false, false]);
  assert.match(bad.res.fields[0].note, /no option matches 'Patent revoked'/);
});

t('month/year pair: fills month name and year, told apart by placeholder options', async () => {
  const r = await onPage(`fill([f('start', '2021-03')]); return state();`);
  assert.equal(r.sm, '3');
  assert.equal(r.sy, '2021');
  assert.equal(r.em, ''); // the end pair is a different group
});

t('month/year pair: year only fills the year, leaves Month, warns "no month known"', async () => {
  const r = await onPage(`const res = fill([f('start', '2019')]); return { res, s: state() };`);
  assert.equal(r.s.sy, '2019');
  assert.equal(r.s.sm, '');
  assert.match(r.res.note, /no month known/);
  assert.equal(r.res.warn, 1);
});

t('currently here ticked: end date is skipped; unticked: end date is filled', async () => {
  const on = await onPage(`fill([f('current', 'true'), f('end', '2023-06')]); return state();`);
  assert.equal(on.cw, true);
  assert.equal(on.em, '');
  assert.equal(on.ey, '');
  const off = await onPage(`fill([f('end', '2023-06'), f('current', 'false')]); return state();`); // order must not matter
  assert.equal(off.cw, false);
  assert.equal(off.em, '6');
  assert.equal(off.ey, '2023');
});

t('describeForm lists the new controls', async () => {
  const r = await onPage(`return R.describeForm([f('employmentType', 'Full-time'), f('start', '2021-03'), f('current', 'false')], F);`);
  assert.equal(r.ok, true);
  assert.equal(r.candidates[0].fields.length, 3);
  assert.equal(r.candidates[0].toFill, 3);
});

t('undo puts back selects, checkboxes, switches, radios and dates', async () => {
  const r = await onPage(`
    const before = state();
    fill([f('employmentType', 'Contract'), f('current', 'false'), f('start', '2021-03'), f('end', '2023-06'),
          f('remote', 'true'), f('patent', 'Patent issued'), f('title', 'Analyst')]);
    const mid = state();
    const u = R.undoForm();
    return { before, mid, after: state(), u, title: $('jt').value };`);
  assert.notDeepEqual(r.mid, r.before);
  assert.deepEqual(r.after, r.before);
  assert.equal(r.title, '');
  assert.equal(r.u.ok, true);
});

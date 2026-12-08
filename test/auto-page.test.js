// Automatic run (level A, ticket 07), page side, in a real browser: lib/auto-page.js against a fake
// edit dialog (test/auto-fixture.html). Proves Save is pressed and read back, a validation message
// is read, the share prompt is left with Skip, a late list still counts, a mismatch drops after one
// retry, Stop halts, and no other button is ever clicked. Skipped when no Edge or Chrome is installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchBrowser } from '../tools/browser-test.mjs';

const auto = readFileSync(new URL('../extension/lib/auto-page.js', import.meta.url), 'utf8');
const fixture = readFileSync(new URL('./auto-fixture.html', import.meta.url), 'utf8');

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

// Run `js` on a fresh fake site with `A` (the auto module), `mk(over)` (an adapter) and `clicks()`.
async function onPage(js) {
  const page = await browser.open(fixture);
  try {
    await page.run(auto);
    return await page.run(`
      const A = globalThis.ResumechoAuto;
      const step = { id: 's1', mode: 'auto', fillable: true, entry: 'e1' };
      let stop = false;
      const mk = (over = {}) => A.createPage({
        doc: document, url: () => window.fakeUrl, pace: async () => {}, sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))),
        stopped: () => stop, interrupt: () => null, saveTimeout: 500,
        fillEntry: async () => { document.getElementById('name').value = 'Cert A'; return { ok: true }; },
        checkEntry: () => A.readBackRows(document, 'Edit license or certification', 'Cert A', { tries: 6, wait: 50, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }),
        ...over });
      const clicks = () => ({ ...window.clicks });
      ${js}`);
  } finally { await page.close(); }
}
const t = (name, fn) => test(name, async (ctx) => {
  if (!browser) return ctx.skip('no Edge or Chrome installed');
  await fn();
});
const onlyAllowed = (clicks) => Object.keys(clicks).filter((k) => !['Save', 'Skip'].includes(k));

t('Run saves, reads back from a list that renders late, and presses only Save', async () => {
  const r = await onPage(`
    window.listDelay = 200;
    const out = await A.runStep(mk(), step);
    return { out, clicks: clicks() };`);
  assert.equal(r.out.outcome, 'saved');
  assert.equal(r.clicks.Save, 1);
  assert.deepEqual(onlyAllowed(r.clicks), []);
});

t('a validation message after Save is read, Save is retried once, then the step drops with the message', async () => {
  const r = await onPage(`
    window.mode = 'invalid';
    const out = await A.runStep(mk(), step);
    return { out, clicks: clicks() };`);
  assert.equal(r.out.outcome, 'dropped');
  assert.match(r.out.reason, /Enter a valid name/);
  assert.equal(r.clicks.Save, 2);
  assert.deepEqual(onlyAllowed(r.clicks), []);
});

t('the share prompt after a save is left with Skip; Post now and Next are never pressed', async () => {
  const r = await onPage(`
    window.mode = 'share';
    const out = await A.runStep(mk({ checkEntry: async () => ({ ok: true }) }), step);
    return { out, clicks: clicks(), url: window.fakeUrl };`);
  assert.equal(r.out.outcome, 'saved');
  assert.equal(r.clicks.Skip, 1);
  assert.equal(r.clicks['Post now'], undefined);
  assert.equal(r.clicks.Next, undefined);
  assert.deepEqual(onlyAllowed(r.clicks), []);
});

t('a read-back that never finds the entry drops the step after one retry, with the reason', async () => {
  const r = await onPage(`
    const out = await A.runStep(mk({ checkEntry: () => A.readBackRows(document, 'Edit license or certification', 'Other name', { tries: 2, wait: 10 }) }), step);
    return { out, clicks: clicks() };`);
  assert.equal(r.out.outcome, 'dropped');
  assert.match(r.out.reason, /Read-back differs: Other name/);
  assert.deepEqual(onlyAllowed(r.clicks), []);
});

t('a Save the site never answers drops the step instead of waiting for ever', async () => {
  const r = await onPage(`
    window.mode = 'silent';
    const out = await A.runStep(mk({ saveTimeout: 300 }), step);
    return { out, clicks: clicks() };`);
  assert.equal(r.out.outcome, 'dropped');
  assert.match(r.out.reason, /no answer/);
  assert.deepEqual(onlyAllowed(r.clicks), []);
});

t('Stop halts before any click and leaves the form as it is', async () => {
  const r = await onPage(`
    stop = true;
    const out = await A.runStep(mk(), step);
    return { out, clicks: clicks(), hidden: document.getElementById('dialog').hidden, name: document.getElementById('name').value };`);
  assert.equal(r.out.outcome, 'stopped');
  assert.deepEqual(r.clicks, {});
  assert.equal(r.hidden, false);
  assert.equal(r.name, '');
});

t('Stop pressed during the run halts at the next move', async () => {
  const r = await onPage(`
    window.mode = 'silent';
    const adapter = mk({ saveTimeout: 100 });
    const origSave = adapter.save;
    adapter.save = async (s) => { const x = await origSave(s); stop = true; return x; };
    const out = await A.runStep(adapter, step);
    return { out, clicks: clicks() };`);
  assert.equal(r.out.outcome, 'stopped');
  assert.equal(r.clicks.Save, 1);
});

t('the press helper refuses every other button, even when asked by name', async () => {
  const r = await onPage(`
    const all = [...document.querySelectorAll('button')];
    const refused = all.filter((b) => !['Save', 'Skip'].includes(b.textContent.trim())).map((b) => A.press(b, 'save') || A.press(b, 'skip'));
    return { refused, clicks: clicks(), found: A.buttons(document, 'save').length };`);
  assert.ok(r.refused.every((x) => x === false));
  assert.deepEqual(r.clicks, {});
  assert.equal(r.found, 1);
});

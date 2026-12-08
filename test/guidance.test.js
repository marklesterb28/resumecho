// Nuances and the guidance widget (ticket 06).
// Data tests: every nuance says where, what and advice. Pure tests: compareJob gives exists, differs
// or not found. Browser tests (headless Edge or Chrome, skipped when none): the alert shows on the
// right form, can be dismissed, and no click lands on the nuance element; the widget reads the
// entry list only after the user presses Check.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nuancesFor, SITE_NOTES } from '../extension/lib/site-notes.js';
import '../extension/lib/guidance.js';
import { launchBrowser } from '../tools/browser-test.mjs';

const G = globalThis.ResumechoGuidance;
const code = readFileSync(new URL('../extension/lib/guidance.js', import.meta.url), 'utf8');

// ---- data ----

test('every nuance has where, what, advice, appears and a safeToAct flag', () => {
  for (const [id, notes] of Object.entries(SITE_NOTES)) {
    for (const n of notes.nuances || []) {
      for (const k of ['where', 'what', 'advice', 'appears']) assert.ok(n[k] && typeof n[k] === 'string', `${id}: ${n.where || '?'} lacks ${k}`);
      assert.equal(typeof n.safeToAct, 'boolean', `${id}: ${n.where} safeToAct`);
      assert.doesNotThrow(() => new RegExp(n.appears, 'i'));
    }
  }
});

test('LinkedIn has all twelve researched nuances; Premium and third-party prompts are not safe to act on', () => {
  const li = nuancesFor('linkedin');
  assert.equal(li.length, 12);
  const active = (t) => G.activeNuances(li, t);
  for (const t of ['Add Duolingo Score', 'Notify network', 'End current position as of now', 'Upgrade to Premium', 'Add contributor']) {
    const a = active(t);
    assert.ok(a.length >= 1, t);
    assert.ok(a.every((n) => n.safeToAct === false), `${t} must not be safeToAct`);
  }
});

test('jobstreet and sites without notes inherit or have no nuances', () => {
  assert.deepEqual(nuancesFor('nope'), []);
  assert.ok(Array.isArray(nuancesFor('jobstreet')));
});

// ---- pure ----

const job = { title: 'Service Desk Agent', company: 'Contoso Retail', startYear: 2021 };

test('compareJob: exists, differs, not found', () => {
  assert.equal(G.compareJob([{ title: 'Service Desk Agent', company: 'Contoso Retail', startYear: 2021 }], job).status, 'exists');
  const d = G.compareJob([{ title: 'Service Desk Agent', company: 'Contoso Retail', startYear: 2020 }], job);
  assert.equal(d.status, 'differs');
  assert.deepEqual(d.diffs, ['start year']);
  assert.equal(G.compareJob([{ title: 'Barista', company: 'Cafe', startYear: 2021 }], job).status, 'not found');
  assert.equal(G.compareJob([], job).status, 'not found');
});

test('worthLine gives one line of advice per status', () => {
  assert.match(G.worthLine(job, { status: 'not found' }), /worth adding Service Desk Agent at Contoso Retail \(2021\)/);
  assert.match(G.worthLine(job, { status: 'exists' }), /nothing to add/);
  assert.match(G.worthLine(job, { status: 'differs', diffs: ['company'] }), /company/);
});

// ---- browser ----

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });
const b = (name, fn) => test(name, async (ctx) => {
  if (!browser) return ctx.skip('no Edge or Chrome installed');
  await fn();
});

const FORM = `<!doctype html><body>
<button id="open">Open</button>
<dialog id="d" role="dialog"><form><h2>Add experience</h2><label>Title <input></label>
<label><input type="checkbox" id="notify" role="switch"> Notify network</label>
<button type="button" id="premium">Upgrade to Premium</button></form></dialog>
<p id="plain">Nothing special.</p>
<ul id="list">
<li>Service Desk Agent<br>Contoso Retail · Full-time<br>Jan 2021 - Feb 2023</li>
<li>IT Support Analyst<br>Example Health<br>Mar 2022 - Present</li>
<li>Barista<br>Cafe Uno<br>2015 - 2016</li>
</ul></body>`;
const CFG = {
  ok: true,
  nuances: nuancesFor('linkedin'),
  entryList: { pages: ['/details/experience'] },
  jobs: [
    { title: 'Service Desk Agent', company: 'Contoso Retail', startYear: 2021 },
    { title: 'IT Support Analyst', company: 'Example Health', startYear: 2023 },
    { title: 'Welder', company: 'Steel Co', startYear: 2010 },
  ],
};

async function onPage(js, html = FORM) {
  const page = await browser.open(html);
  try {
    await page.run(code);
    return await page.run(`
      const cfg = ${JSON.stringify(CFG)};
      const clicks = [];
      document.addEventListener('click', (e) => clicks.push(e.target.id || e.target.tagName), true);
      const mk = (pathname) => globalThis.ResumechoGuidance.mount({
        send: async () => cfg, mode: 'open', loc: { pathname, href: 'https://www.linkedin.com' + pathname } });
      const sh = () => document.querySelector('resumecho-guide').shadowRoot;
      const alerts = () => [...sh().querySelectorAll('.alert')].map((a) => a.textContent);
      ${js}`);
  } finally { await page.close(); }
}

b('alert shows on the form that has the nuance, not elsewhere, and is dismissible', async () => {
  const r = await onPage(`
    const g = mk('/in/me/');
    await g.refresh();
    const before = alerts();
    document.getElementById('d').show();
    await g.refresh();
    const open = alerts();
    sh().querySelector('.alert .x').click();
    const after = alerts();
    await g.refresh();
    return { before, open, after, again: alerts() };`);
  assert.deepEqual(r.before, []);
  assert.ok(r.open.some((t) => /Notify network/.test(t)) && r.open.some((t) => /Upgrade to Premium/.test(t)));
  assert.equal(r.after.length, r.open.length - 1);
  assert.equal(r.again.length, r.after.length, 'a dismissed alert stays dismissed');
});

b('tips sit beside their control, not in the stack', async () => {
  const r = await onPage(`
    const g = mk('/in/me/');
    document.getElementById('d').show();
    await g.refresh();
    const notify = document.getElementById('notify').closest('label').getBoundingClientRect();
    const a = [...sh().querySelectorAll('.alert')].find((x) => /Notify network/.test(x.textContent));
    const ar = a.getBoundingClientRect();
    return { beside: a.classList.contains('beside'), near: Math.abs(ar.top - notify.top) < 40 || Math.abs(ar.top - notify.bottom) < 40 };`);
  assert.ok(r.beside && r.near, JSON.stringify(r));
});

b('photo tip shows only inside a dialog; Job line only on a work form', async () => {
  const photo = '<!doctype html><body><p>Open to work frames</p><dialog id="d" role="dialog"><p>Add frame</p></dialog></body>';
  const r = await onPage(`
    const g = mk('/in/me/');
    await g.refresh();
    const plain = alerts();
    document.getElementById('d').show();
    await g.refresh();
    return { plain, inDialog: alerts() };`, photo);
  assert.deepEqual(r.plain, []);
  assert.ok(r.inDialog.some((t) => /Profile photo/.test(t)));
  const j = await onPage(`
    const g = mk('/in/me/');
    await g.refresh();
    sh().querySelector('.tab').click();
    const before = sh().querySelector('.panel').textContent;
    document.getElementById('d').show();
    await g.refresh();
    sh().querySelector('.tab').click(); sh().querySelector('.tab').click();
    return { before, after: sh().querySelector('.panel').textContent };`);
  assert.ok(!/Job:/.test(j.before));
  assert.match(j.after, /Job: Service Desk Agent · Contoso Retail · 2021/);
});

b('no click event ever lands on the nuance element', async () => {
  const r = await onPage(`
    const g = mk('/in/me/');
    document.getElementById('d').show();
    await g.refresh();
    sh().querySelector('.tab').click();
    sh().querySelector('.alert .x').click();
    await g.refresh();
    return { clicks, notify: document.getElementById('notify').checked };`);
  assert.ok(!r.clicks.includes('notify') && !r.clicks.includes('premium'), JSON.stringify(r.clicks));
  assert.equal(r.notify, false);
});

b('widget: exists, differs, not found from the entry list, only after Check', async () => {
  const r = await onPage(`
    const g = mk('/in/me/details/experience/');
    await g.refresh();
    const s = sh();
    s.querySelector('.tab').click();
    const result = () => (s.querySelector('.result') || {}).textContent || '';
    const none = result();
    const btn = (t) => [...s.querySelectorAll('button')].find((x) => x.textContent === t);
    btn('Check on my profile').click(); const first = result();
    btn('Next job').click(); const second = result();
    btn('Next job').click(); const third = result();
    return { none, first, second, third };`);
  assert.equal(r.none, '');
  assert.match(r.first, /^Exists/);
  assert.match(r.second, /^Differs/);
  assert.match(r.third, /^Not found.*worth adding Welder at Steel Co/);
});

b('widget refuses to read a page that is not the user\'s own entry list', async () => {
  const r = await onPage(`
    const g = mk('/in/someone-else/');
    await g.refresh();
    const s = sh();
    s.querySelector('.tab').click();
    [...s.querySelectorAll('button')].find((x) => x.textContent === 'Check on my profile').click();
    return (s.querySelector('.result') || {}).textContent;`);
  assert.match(r, /Open your own Experience list/);
});

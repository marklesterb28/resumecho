// Ticket 04: interruption detector and the paused run state. Pure functions, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/lib/interrupts.js';
import { planRun, advance, runAction, pauseRun, isPaused } from '../extension/lib/run.js';
import { readFileSync } from 'node:fs';

const I = globalThis.ResumechoInterrupts;
const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const li = 'https://www.linkedin.com';
const page = (o) => ({ url: `${li}/in/me/`, text: 'Mark Lester · Experience', signInForm: false, formExpected: false, ...o });

// ---- detector: one fixture per kind ----
const FIXTURES = {
  checkpoint: [page({ url: `${li}/checkpoint/challenge/abc` }), page({ text: "Let's do a quick security check" })],
  signin: [page({ url: `${li}/login?session_redirect=x` }), page({ signInForm: true })],
  discard: [page({ text: 'Discard changes\nAll unsaved changes will be discarded' })],
  wrongpage: [page({ url: `${li}/in/me/overlay/background-photo/`, formExpected: true })],
  error: [page({ text: 'Something went wrong' }), page({ text: 'Please try again later' })],
};
for (const [kind, pages] of Object.entries(FIXTURES)) {
  test(`detects ${kind}`, () => {
    for (const p of pages) {
      const r = I.detect(p, 'linkedin');
      assert.equal(r?.kind, kind);
      assert.ok(r.message.length > 10);
    }
  });
}

test('normal page and an expected open form are not interruptions', () => {
  assert.equal(I.detect(page(), 'linkedin'), null);
  assert.equal(I.detect(page({ url: `${li}/in/me/edit/forms/position/new/`, formExpected: true }), 'linkedin'), null);
});

test('/overlay/ is only a wrong page when a form was expected', () => {
  assert.equal(I.detect(page({ url: `${li}/in/me/overlay/x/`, formExpected: false }), 'linkedin'), null);
});

test('hooks are data: a custom hook list changes detection without code edits', () => {
  const hooks = [{ kind: 'error', text: ['maintenance window'], message: 'Site is down. Wait, then press Continue.' }];
  assert.equal(I.detect(page({ text: 'Maintenance window' }), hooks)?.kind, 'error');
  assert.equal(I.detect(page({ text: "Let's do a quick security check" }), hooks), null);
  assert.ok(I.HOOKS.linkedin.every((h) => 'confirmed' in h));
  assert.ok(I.HOOKS.linkedin.filter((h) => h.kind === 'checkpoint').every((h) => h.confirmed === false));
});

test('unknown site has no hooks and never pauses', () => {
  assert.equal(I.detect(page({ url: `${li}/checkpoint/x` }), 'nosuchsite'), null);
});

// ---- run state ----
const startRun = async (extra = {}) => {
  const store = { profile: sample(), snapshots: {}, settings: { signedIn: { linkedin: true } }, ...extra };
  const io = { get: async (k, d) => (k in store ? store[k] : d), set: async (k, v) => { store[k] = v; } };
  await runAction('start', io);
  return { io, store };
};
const intr = { kind: 'checkpoint', message: "LinkedIn wants a security check. Solve it in the page, then press Continue." };

test('pause records kind, message, step and field; the run keeps its position', async () => {
  const { io, store } = await startRun();
  await runAction('at', io, { field: 'headline' });
  const r = await runAction('pause', io, { interrupt: intr });
  assert.deepEqual(r.run.paused, { kind: 'checkpoint', message: intr.message, step: 0, field: 'headline' });
  assert.equal(r.run.index, 0);
  assert.ok(isPaused(store.run));
});

test('no action while paused: advance, saved and fields do nothing', async () => {
  const { io } = await startRun();
  await runAction('pause', io, { interrupt: intr });
  const before = (await runAction('state', io)).run;
  assert.equal(advance(before, 'saved'), before);
  const r = await runAction('saved', io);
  assert.equal(r.run.index, 0);
  assert.deepEqual(r.run.results, []);
  assert.match(r.note, /paused/i);
  const at = await runAction('at', io, { field: 'about' });
  assert.equal(at.run.field, before.field ?? null);
});

test('a second pause does not overwrite the first', async () => {
  const { io } = await startRun();
  await runAction('at', io, { field: 'headline' });
  await runAction('pause', io, { interrupt: intr });
  const r = await runAction('pause', io, { interrupt: { kind: 'error', message: 'later error' } });
  assert.equal(r.run.paused.kind, 'checkpoint');
});

test('Continue resumes at the same field when the page is back and values hold', async () => {
  const { io } = await startRun();
  await runAction('at', io, { field: 'about' });
  await runAction('pause', io, { interrupt: intr });
  const r = await runAction('continue', io, { page: page({ formBack: true, valuesHold: true }) });
  assert.equal(r.run.paused, null);
  assert.equal(r.run.field, 'about');
  assert.equal(r.run.index, 0);
});

test('Continue while the challenge is still there stays paused', async () => {
  const { io } = await startRun();
  await runAction('pause', io, { interrupt: intr });
  const r = await runAction('continue', io, { page: page({ url: `${li}/checkpoint/x`, formBack: false, valuesHold: false }) });
  assert.equal(r.run.paused.kind, 'checkpoint');
  assert.ok(!r.run.paused.changed);
  assert.match(r.note, /still/i);
});

test('Continue on a changed page offers Stop or Skip, not a resume', async () => {
  const { io } = await startRun();
  await runAction('at', io, { field: 'about' });
  await runAction('pause', io, { interrupt: intr });
  for (const p of [page({ formBack: false, valuesHold: true }), page({ formBack: true, valuesHold: false })]) {
    const r = await runAction('continue', io, { page: p });
    assert.equal(r.run.paused.changed, true);
    assert.match(r.run.paused.message, /this page changed/i);
    assert.equal(r.run.paused.field, 'about');
  }
});

test('Skip drops the paused step to level B or C with the reason, and unpauses', async () => {
  const { io } = await startRun();
  const mode = (await runAction('state', io)).run.steps[0].mode;
  await runAction('pause', io, { interrupt: intr });
  const r = await runAction('skip', io);
  const s = r.run.steps[0];
  assert.equal(r.run.paused, null);
  assert.equal(r.run.index, 0);
  assert.equal(s.modeFrom, mode);
  assert.ok(['fill', 'copy'].includes(s.mode));
  assert.match(s.modeReason, /security check/i);
  const down = { auto: 'fill', fill: 'copy', copy: 'copy' };
  assert.equal(s.mode, down[mode]);
});

test('Stop ends the run, even while paused', async () => {
  const { io, store } = await startRun();
  await runAction('pause', io, { interrupt: intr });
  const r = await runAction('stop', io);
  assert.equal(r.run, null);
  assert.equal(store.run, null);
});

test('run state survives a reload: it is plain JSON and resumes from storage', async () => {
  const { io, store } = await startRun();
  await runAction('at', io, { field: 'about' });
  await runAction('pause', io, { interrupt: intr });
  store.run = JSON.parse(JSON.stringify(store.run)); // what chrome.storage gives back after a reload
  const r = await runAction('continue', io, { page: page({ formBack: true, valuesHold: true }) });
  assert.equal(r.run.field, 'about');
  assert.equal(r.run.paused, null);
});

test('pauseRun leaves a finished or missing run alone', () => {
  assert.equal(pauseRun(null, intr), null);
  const done = { steps: [], index: 0, results: [], finished: true };
  assert.equal(pauseRun(done, intr), done);
});

test('planRun is unchanged by pausing support', () => {
  assert.ok(planRun(sample(), {}, { signedIn: { linkedin: true } }).steps.length > 0);
});

// ---- fixture pages: what the content script reads from real-looking HTML ----
import { parseHTML } from '../tools/mini-dom.mjs';
const fx = (n) => parseHTML(readFileSync(new URL(`./interrupt-fixtures/${n}.html`, import.meta.url), 'utf8'));
const readPage = (n, url) => {
  const d = fx(n);
  return { url, text: d.querySelector('body').textContent, signInForm: !!d.querySelector('input[type=password]'), formExpected: false };
};
test('fixture pages: each kind is detected, the plain form is not', () => {
  assert.equal(I.detect(readPage('checkpoint', `${li}/in/me/`), 'linkedin')?.kind, 'checkpoint');
  assert.equal(I.detect(readPage('signin', `${li}/in/me/`), 'linkedin')?.kind, 'signin');
  assert.equal(I.detect(readPage('discard', `${li}/in/me/`), 'linkedin')?.kind, 'discard');
  assert.equal(I.detect(readPage('error', `${li}/in/me/`), 'linkedin')?.kind, 'error');
  assert.equal(I.detect(readPage('form', `${li}/in/me/`), 'linkedin'), null);
  assert.equal(I.detect({ ...readPage('form', `${li}/in/me/overlay/x/`), formExpected: true }, 'linkedin')?.kind, 'wrongpage');
});

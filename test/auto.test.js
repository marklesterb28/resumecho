// Automatic run (level A), ticket 07. Pure logic: the risk notice that gates level A, the plan
// and stored-run changes, and the step and run loops driven by a fake page adapter.
// The real page code runs against a fake site in test/auto-page.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noticeFor, isAccepted, acceptNotice, stopAuto, effectiveMode, termsHash } from '../extension/lib/auto.js';
import { planRun, runAction } from '../extension/lib/run.js';
import { SITES } from '../extension/lib/sites.js';
import '../extension/lib/auto-page.js';

const A = globalThis.ResumechoAuto;
const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const mem = (init = {}) => {
  const m = { ...init };
  return { m, get: async (k, d) => (k in m ? structuredClone(m[k]) : d), set: async (k, v) => { m[k] = structuredClone(v); } };
};

// ---- the risk notice ----

test('level A is off until the site notice is accepted', () => {
  const asked = { modes: { linkedin: 'auto' } };
  assert.equal(effectiveMode(asked, 'linkedin'), 'fill', 'asking for A without accepting changes nothing');
  assert.equal(isAccepted(asked, 'linkedin'), false);
  const s = acceptNotice({ modes: {} }, 'linkedin');
  assert.equal(s.modes.linkedin, 'auto');
  assert.equal(isAccepted(s, 'linkedin'), true);
  assert.equal(effectiveMode(s, 'linkedin'), 'auto');
  assert.equal(effectiveMode({}, 'linkedin'), 'fill');
});

test('the notice shows the site terms line, a ban warning and the stored hash of that line', () => {
  const n = noticeFor('linkedin');
  assert.equal(n.terms, SITES.linkedin.terms);
  assert.match(n.warning, /restricted or banned/i);
  assert.equal(n.hash, termsHash(SITES.linkedin.terms));
  assert.equal(n.strict, false);
});

test('the notice comes back when the terms line changes', () => {
  const s = acceptNotice({}, 'upwork');
  const old = { ...s, autoNotice: { upwork: termsHash('an older terms line') } };
  assert.equal(isAccepted(old, 'upwork'), false);
  assert.equal(effectiveMode(old, 'upwork'), 'fill');
});

test('accepting one site does not accept another', () => {
  const s = acceptNotice({}, 'linkedin');
  assert.equal(effectiveMode({ ...s, modes: { ...s.modes, indeed: 'auto' } }, 'indeed'), 'fill');
});

test('stopping automatic mode puts the site back to its default level', () => {
  const s = stopAuto(acceptNotice({}, 'linkedin'), 'linkedin');
  assert.equal(effectiveMode(s, 'linkedin'), 'fill');
  assert.equal(s.modes.linkedin, undefined);
});

test('OnlineJobs.ph stays copy until the user opts in with its stricter notice', () => {
  assert.equal(effectiveMode({}, 'onlinejobs'), 'copy');
  assert.equal(effectiveMode({ modes: { onlinejobs: 'auto' } }, 'onlinejobs'), 'copy');
  const n = noticeFor('onlinejobs');
  assert.equal(n.strict, true);
  assert.match(n.warning, /automated means/i);
  assert.ok(n.warning.length > noticeFor('linkedin').warning.length);
  assert.equal(effectiveMode(acceptNotice({}, 'onlinejobs'), 'onlinejobs'), 'auto');
  assert.equal(effectiveMode(stopAuto(acceptNotice({}, 'onlinejobs'), 'onlinejobs'), 'onlinejobs'), 'copy');
});

test('a guided run plans automatic steps only for accepted sites', () => {
  const p = sample();
  const base = { signedIn: { linkedin: true } };
  const none = planRun(p, {}, { ...base, modes: { linkedin: 'auto' } }).steps;
  assert.ok(none.length && none.every((s) => s.mode === 'fill'));
  const yes = planRun(p, {}, acceptNotice(base, 'linkedin')).steps;
  assert.ok(yes.some((s) => s.mode === 'auto'));
});

// ---- the run object ----

test('"drop" moves the current automatic step to B with the reason and stays on it', async () => {
  const io = mem({ profile: sample(), settings: acceptNotice({ signedIn: { linkedin: true } }, 'linkedin'), snapshots: {} });
  const { run } = await runAction('start', io);
  const first = run.steps[0];
  assert.equal(first.mode, 'auto');
  const r = await runAction('drop', io, { reason: 'Read-back differs: Name' });
  assert.equal(r.run.index, 0);
  assert.equal(r.run.steps[0].mode, 'fill');
  assert.equal(r.run.steps[0].modeFrom, 'auto');
  assert.equal(r.run.steps[0].modeReason, 'Read-back differs: Name');
  assert.match(r.note, /fill mode|moved to/i);
});

test('"drop" with no run changes nothing', async () => {
  const r = await runAction('drop', mem(), { reason: 'x' });
  assert.equal(r.run, null);
});

// ---- the buttons the run may press ----

test('Save is the only button the run presses; everything else is refused', () => {
  assert.equal(A.allowedPress('Save'), 'save');
  assert.equal(A.allowedPress('  save '), 'save');
  assert.equal(A.allowedPress('Skip'), 'skip');
  for (const t of ['Apply', 'Submit application', 'Send', 'Send now', 'Connect', 'Post now', 'Next', 'Notify network', 'Follow', 'Save and apply', 'Save as draft']) {
    assert.equal(A.allowedPress(t), null, t);
  }
});

// ---- one step ----

const step = { site: 'linkedin', siteName: 'LinkedIn', group: 'Certification: AWS', entry: 'cert:aws', keys: ['a'], mode: 'auto', fillable: true };
const adapter = (over = {}) => {
  const log = [];
  const a = {
    log,
    stopped: () => false,
    interrupt: () => null,
    pace: async () => { log.push('pace'); },
    fill: async () => { log.push('fill'); return { ok: true }; },
    save: async () => { log.push('save'); return { ok: true }; },
    readBack: async () => { log.push('readBack'); return { ok: true, mismatches: [] }; },
    ...over,
  };
  return a;
};

test('a step fills, saves, then reads back, in that order', async () => {
  const a = adapter();
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'saved');
  assert.deepEqual(a.log.filter((x) => x !== 'pace'), ['fill', 'save', 'readBack']);
});

test('a failed read-back retries the save once, then passes', async () => {
  let n = 0;
  const a = adapter({ readBack: async () => (++n === 1 ? { ok: false, mismatches: ['Name'] } : { ok: true, mismatches: [] }) });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'saved');
  assert.equal(r.retried, true);
  assert.equal(a.log.filter((x) => x === 'save').length, 2);
});

test('a mismatch after the one retry drops the step with the reason', async () => {
  const a = adapter({ readBack: async () => ({ ok: false, mismatches: ['Name', 'Issuing organization'] }) });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'dropped');
  assert.match(r.reason, /Name/);
  assert.match(r.reason, /Issuing organization/);
  assert.equal(a.log.filter((x) => x === 'save').length, 2, 'never a second retry');
});

test('a save the site rejects is retried once, then dropped with the site message', async () => {
  let saves = 0;
  const a = adapter({ save: async () => { saves++; return { ok: false, reason: 'Enter a valid date' }; } });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'dropped');
  assert.match(r.reason, /Enter a valid date/);
  assert.equal(saves, 2);
  assert.ok(!a.log.includes('readBack'));
});

test('a form that cannot be filled drops the step before any save', async () => {
  const a = adapter({ fill: async () => ({ ok: false, reason: 'Required field Name is empty' }) });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'dropped');
  assert.match(r.reason, /Required field Name/);
  assert.ok(!a.log.includes('save'));
});

test('Stop halts a step before the next action and presses nothing', async () => {
  let stop = false;
  const a = adapter({ fill: async () => { stop = true; return { ok: true }; }, stopped: () => stop });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'stopped');
  assert.ok(!a.log.includes('save'));
});

test('an interruption pauses the step instead of saving', async () => {
  const a = adapter({ interrupt: () => ({ kind: 'checkpoint', message: 'security check' }) });
  const r = await A.runStep(a, step);
  assert.equal(r.outcome, 'paused');
  assert.equal(r.interrupt.kind, 'checkpoint');
  assert.ok(!a.log.includes('save'));
});

// ---- the loop over a run ----

const loopHarness = (steps, over = {}) => {
  const calls = [];
  let index = 0;
  const h = {
    calls,
    state: async () => ({ step: steps[index] || null }),
    act: async (action, payload) => { calls.push([action, payload]); if (action === 'saved' || action === 'drop') { if (action === 'saved') index++; } return {}; },
    ...adapter(over),
  };
  return h;
};

test('the loop saves each automatic step and marks it saved, then finishes', async () => {
  const h = loopHarness([step, { ...step, entry: 'cert:b' }]);
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'finished');
  assert.deepEqual(h.calls.map((c) => c[0]), ['saved', 'saved']);
});

test('the loop stops at the first step that is not automatic, leaving it to the user', async () => {
  const h = loopHarness([step, { ...step, mode: 'fill' }]);
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'manual');
  assert.deepEqual(h.calls.map((c) => c[0]), ['saved']);
});

test('the loop hands a removed step, which is deleted by hand, to B without touching the page', async () => {
  const gone = { ...step, removed: true, fillable: false };
  const h = loopHarness([gone]);
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'manual');
  assert.equal(h.calls[0][0], 'drop');
  assert.ok(!h.log.includes('fill'));
});

test('Stop ends the loop, drops the current step to B and leaves the form alone', async () => {
  let stop = false;
  const h = loopHarness([step, { ...step, entry: 'cert:b' }], { save: async () => { stop = true; return { ok: true }; }, stopped: () => stop });
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'stopped');
  assert.ok(h.calls.some((c) => c[0] === 'drop' && /stopped/i.test(c[1].reason)));
  assert.ok(!h.calls.some((c) => c[0] === 'saved'), 'a step stopped mid-save is not marked as saved');
});

test('an interruption pauses the stored run and the loop returns', async () => {
  const h = loopHarness([step], { interrupt: () => ({ kind: 'signin', message: 'sign in' }) });
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'paused');
  assert.deepEqual(h.calls[0], ['pause', { interrupt: { kind: 'signin', message: 'sign in' } }]);
});

test('a dropped step goes to B and the loop leaves it there', async () => {
  const h = loopHarness([step], { readBack: async () => ({ ok: false, mismatches: ['Name'] }) });
  const r = await A.runLoop(h);
  assert.equal(r.outcome, 'manual');
  assert.equal(h.calls[0][0], 'drop');
  assert.match(h.calls[0][1].reason, /Name/);
});

test('the loop waits at human pace between steps', async () => {
  const h = loopHarness([step, { ...step, entry: 'cert:b' }]);
  await A.runLoop(h);
  assert.ok(h.log.filter((x) => x === 'pace').length >= 2);
});

test('lib/run.js stays click-free: the page code owns every click', () => {
  const src = readFileSync(new URL('../extension/lib/run.js', import.meta.url), 'utf8') + readFileSync(new URL('../extension/lib/auto.js', import.meta.url), 'utf8');
  assert.ok(!/\.click\(|\.submit\(|requestSubmit/.test(src));
});

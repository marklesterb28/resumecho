import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planRun, markKeysSynced, advance, runAction, entryOf } from '../extension/lib/run.js';
import { render } from '../extension/lib/renderers.js';
import { snapshot, diff } from '../extension/lib/diff.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const signedIn = { signedIn: { linkedin: true, upwork: true } };

test('entryOf groups a role\'s fields and keeps page-wide fields apart', () => {
  assert.equal(entryOf('work:acme:2021-01:title'), 'work:acme:2021-01');
  assert.equal(entryOf('headline'), '');
});

test('a run covers only signed-in sites with changes, one step per edit form', () => {
  const p = sample();
  const { steps, skippedSites } = planRun(p, {}, signedIn);
  assert.deepEqual([...new Set(steps.map((s) => s.site))], ['linkedin', 'upwork']);
  assert.ok(skippedSites.includes('indeed') && skippedSites.includes('onlinejobs'));
  // Each step is one rendered group, and every changed key is in exactly one step.
  const li = steps.filter((s) => s.site === 'linkedin');
  assert.equal(new Set(li.map((s) => s.group)).size, li.length);
  const keys = li.flatMap((s) => s.keys);
  assert.deepEqual(keys.sort(), render(p, 'linkedin').fields.map((f) => f.key).sort());
  // A role's step carries its entry id, used by Fill whole form.
  const role = li.find((s) => s.entry.startsWith('work:'));
  assert.ok(role.keys.every((k) => entryOf(k) === role.entry));
});

test('up-to-date sites are left out', () => {
  const p = sample();
  const snaps = { linkedin: snapshot(render(p, 'linkedin')) };
  const { steps } = planRun(p, snaps, signedIn);
  assert.ok(steps.every((s) => s.site !== 'linkedin'));
});

test('marking one step synced leaves the other fields changed', () => {
  const p = sample();
  const r = render(p, 'linkedin');
  const snap = markKeysSynced(undefined, r, ['about']);
  const d = diff(r, snap);
  assert.ok(!d.changes.some((c) => c.key === 'about'));
  assert.ok(d.changes.some((c) => c.key === 'headline'));
  // A removed field is dropped from the snapshot when its step is saved.
  const old = { takenAt: 'x', fields: { ...snapshot(r).fields, 'work:gone:2000-01:title': 'Old job' } };
  assert.ok(!('work:gone:2000-01:title' in markKeysSynced(old, r, ['work:gone:2000-01:title']).fields));
});

test('a removed entry becomes its own "delete by hand" step', () => {
  const p = sample();
  const r = render(p, 'linkedin');
  const snaps = { linkedin: { takenAt: 'x', fields: { ...snapshot(r).fields, 'work:gone:2000-01:title': 'Old job' } } };
  const { steps } = planRun(p, snaps, { signedIn: { linkedin: true } });
  assert.equal(steps.length, 1);
  assert.equal(steps[0].removed, true);
});

test('advance records the outcome and finishes after the last step', () => {
  let run = { steps: [{}, {}], index: 0, results: [], finished: false };
  run = advance(run, 'saved');
  assert.deepEqual([run.index, run.finished], [1, false]);
  run = advance(run, 'skip');
  assert.deepEqual([run.results, run.finished], [['saved', 'skip'], true]);
});

test('runAction: start, saved marks only that step, skip does not, stop clears', async () => {
  const mem = { profile: sample(), settings: { signedIn: { linkedin: true } } };
  const io = { get: async (k, f = null) => mem[k] ?? f, set: async (k, v) => { mem[k] = v; } };
  let res = await runAction('start', io);
  const total = res.run.steps.length;
  assert.ok(total > 1);
  const first = res.step;
  res = await runAction('saved', io);
  assert.equal(res.run.index, 1);
  const d = diff(render(mem.profile, 'linkedin'), mem.snapshots.linkedin);
  assert.ok(first.keys.every((k) => !d.changes.some((c) => c.key === k)));
  assert.equal(d.changes.length, render(mem.profile, 'linkedin').fields.length - first.keys.length);
  const before = JSON.stringify(mem.snapshots);
  res = await runAction('skip', io);
  assert.equal(JSON.stringify(mem.snapshots), before);
  res = await runAction('stop', io);
  assert.equal(mem.run, null);
});

test('the run never presses Save: no clicks or submits in the run code', () => {
  const code = readFileSync(new URL('../extension/lib/run.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\.click\(|\.submit\(|requestSubmit/);
});

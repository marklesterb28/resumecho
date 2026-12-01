import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklist } from '../extension/lib/checklist.js';

const profile = { basics: { name: 'A' } };
const ticks = (c) => c.items.filter((i) => i.done).map((i) => i.id);

test('hidden with no profile', () => {
  assert.equal(checklist({ settings: {} }).show, false);
  assert.equal(checklist().show, false);
});
test('fresh profile: only the first item is ticked', () => {
  const c = checklist({ profile, settings: {}, snapshots: {} });
  assert.equal(c.show, true);
  assert.deepEqual(ticks(c), ['profile']);
  assert.equal(c.doneCount, 1);
});
test('review ticks from the reviewed flag', () => {
  assert.deepEqual(ticks(checklist({ profile, settings: { profileReviewed: true } })), ['profile', 'review']);
});
test('roles tick when a preferred role has a title', () => {
  const p = { ...profile, 'x-resumecho': { preferredRoles: [{ title: 'IT Support Analyst', keywords: [] }] } };
  assert.ok(ticks(checklist({ profile: p })).includes('roles'));
  const empty = { ...profile, 'x-resumecho': { preferredRoles: [{ title: '', keywords: [] }] } };
  assert.ok(!ticks(checklist({ profile: empty })).includes('roles'));
});
test('sync ticks once any site has a snapshot', () => {
  assert.ok(ticks(checklist({ profile, snapshots: { linkedin: { takenAt: 1 } } })).includes('sync'));
});
test('all done is reported', () => {
  const p = { ...profile, 'x-resumecho': { preferredRoles: [{ title: 'X' }] } };
  const c = checklist({ profile: p, settings: { profileReviewed: true }, snapshots: { a: {} } });
  assert.equal(c.allDone, true);
});
test('dismissed stays hidden', () => {
  assert.equal(checklist({ profile, settings: { checklistDismissed: true } }).show, false);
});

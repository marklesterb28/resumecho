import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES, emptyState, migrate, addApplication, updateApplication, removeApplication,
  setStatus, toCSV, toJSON,
} from '../extension/lib/applications.js';

const T0 = Date.parse('2026-12-01T10:00:00Z');
const DAY = 86400000;

test('the status set is fixed', () => {
  assert.deepEqual(STATUSES, ['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn']);
});

test('add: fills defaults, trims text, keeps the ad, never mutates the old state', () => {
  const s0 = emptyState();
  const { state, item } = addApplication(s0, { title: '  IT Support  ', company: 'Acme', site: 'linkedin', url: 'https://x/1', adText: 'Ad' }, T0);
  assert.equal(s0.items.length, 0);
  assert.equal(state.items.length, 1);
  assert.equal(item.title, 'IT Support');
  assert.equal(item.status, 'saved');
  assert.equal(item.savedAt, T0);
  assert.equal(item.appliedAt, null);
  assert.equal(item.followUpAt, null);
  assert.equal(item.tailoredVersionId, null);
  assert.deepEqual(item.contacts, []);
  assert.equal(item.adText, 'Ad');
  assert.ok(item.id);
});

test('add: a title or a company is required, an unknown status is refused', () => {
  assert.throws(() => addApplication(emptyState(), {}, T0), /title or company/);
  assert.throws(() => addApplication(emptyState(), { title: 'x', status: 'dreaming' }, T0), /status/);
});

test('add: two applications get different ids', () => {
  const a = addApplication(emptyState(), { title: 'A' }, T0);
  const b = addApplication(a.state, { title: 'B' }, T0);
  assert.notEqual(a.item.id, b.item.id);
});

test('update: changes only the given fields and stamps updatedAt; id and savedAt cannot change', () => {
  const { state, item } = addApplication(emptyState(), { title: 'A', company: 'Acme' }, T0);
  const s2 = updateApplication(state, item.id, { notes: 'call Tue', id: 'hack', savedAt: 1 }, T0 + 5);
  const got = s2.items[0];
  assert.equal(got.notes, 'call Tue');
  assert.equal(got.company, 'Acme');
  assert.equal(got.id, item.id);
  assert.equal(got.savedAt, T0);
  assert.equal(got.updatedAt, T0 + 5);
  assert.throws(() => updateApplication(state, 'nope', {}, T0), /not found/);
});

test('setStatus applied: stamps appliedAt once and suggests a follow-up 7 days later', () => {
  const { state, item } = addApplication(emptyState(), { title: 'A' }, T0);
  const s2 = setStatus(state, item.id, 'applied', T0 + DAY);
  assert.equal(s2.items[0].appliedAt, T0 + DAY);
  assert.equal(s2.items[0].followUpAt, T0 + 8 * DAY);
  // Moving on and back does not restamp the date or overwrite a follow-up the user set.
  const s3 = updateApplication(s2, item.id, { followUpAt: T0 + 20 * DAY }, T0 + 2 * DAY);
  const s4 = setStatus(setStatus(s3, item.id, 'interview', T0 + 3 * DAY), item.id, 'applied', T0 + 4 * DAY);
  assert.equal(s4.items[0].appliedAt, T0 + DAY);
  assert.equal(s4.items[0].followUpAt, T0 + 20 * DAY);
});

test('setStatus to a closing status clears the follow-up', () => {
  const { state, item } = addApplication(emptyState(), { title: 'A' }, T0);
  const s2 = setStatus(setStatus(state, item.id, 'applied', T0), item.id, 'rejected', T0 + DAY);
  assert.equal(s2.items[0].status, 'rejected');
  assert.equal(s2.items[0].followUpAt, null);
  assert.throws(() => setStatus(state, item.id, 'dreaming', T0), /status/);
});

test('remove drops one application', () => {
  const a = addApplication(emptyState(), { title: 'A' }, T0);
  const b = addApplication(a.state, { title: 'B' }, T0);
  const s = removeApplication(b.state, a.item.id);
  assert.deepEqual(s.items.map((i) => i.title), ['B']);
});

test('migrate: bad or missing data gives an empty state; unknown statuses fall back to saved', () => {
  assert.deepEqual(migrate(null), emptyState());
  assert.deepEqual(migrate('junk'), emptyState());
  const s = migrate({ version: 1, items: [{ id: 'x', title: 'A', status: 'weird' }, null, 5] });
  assert.equal(s.items.length, 1);
  assert.equal(s.items[0].status, 'saved');
  assert.deepEqual(s.items[0].contacts, []);
});

test('CSV: header row, quoted commas and newlines, doubled quotes, formula cells defused', () => {
  const { state } = addApplication(emptyState(), { title: 'Eng, "Senior"', company: '=SUM(A1)', notes: 'line1\nline2', site: 'seek' }, T0);
  const csv = toCSV(state.items);
  const [head, ...rest] = csv.split('\r\n');
  assert.equal(head, 'title,company,site,url,status,savedAt,appliedAt,followUpAt,notes');
  assert.equal(rest.join('\r\n'), '"Eng, ""Senior""",\'=SUM(A1),seek,,saved,2026-12-01,,,"line1\nline2"');
});

test('JSON export round-trips through migrate', () => {
  const { state } = addApplication(emptyState(), { title: 'A', company: 'B', contacts: [{ name: 'Sam', role: 'HR', email: 's@x.com' }] }, T0);
  assert.deepEqual(migrate(JSON.parse(toJSON(state))), state);
});

test('filterApplications: by status, by search text, sorted', async () => {
  const { filterApplications } = await import('../extension/lib/applications.js');
  let s = emptyState();
  s = addApplication(s, { title: 'IT Support', company: 'Zed' }, T0).state;
  s = addApplication(s, { title: 'Helpdesk', company: 'Acme', notes: 'remote' }, T0 + 10).state;
  const [a, b] = s.items;
  s = setStatus(s, a.id, 'applied', T0 + 20);
  assert.deepEqual(filterApplications(s.items, { status: 'applied' }).map((i) => i.company), ['Zed']);
  assert.deepEqual(filterApplications(s.items, { q: ' REMOTE ' }).map((i) => i.company), ['Acme']);
  assert.deepEqual(filterApplications(s.items, { sort: 'company' }).map((i) => i.company), ['Acme', 'Zed']);
  assert.deepEqual(filterApplications(s.items, { sort: 'followUp' }).map((i) => i.company), ['Zed', 'Acme']);
  assert.deepEqual(filterApplications(s.items).map((i) => i.company), ['Zed', 'Acme']);
});

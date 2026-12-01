import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueReminders, notificationFor, runReminders, syncAlarm, requestPermission, hasPermission, ALARM, PERMISSIONS } from '../extension/lib/reminders.js';
import { emptyState, addApplication, migrate } from '../extension/lib/applications.js';

const NOW = Date.parse('2026-12-08T10:00:00Z');
const app = (o) => ({ id: 'a', title: 'Dev', company: 'Acme', status: 'applied', followUpAt: NOW - 1000, remind: true, ...o });

test('due: only open, switched-on applications whose day has come', () => {
  const items = [app({ id: '1' }), app({ id: '2', followUpAt: NOW + 5000 }), app({ id: '3', followUpAt: null }),
    app({ id: '4', status: 'rejected' }), app({ id: '5', remind: false })];
  assert.deepEqual(dueReminders(items, {}, NOW).map((i) => i.id), ['1']);
});

test('due: not again for the same date, but again when the date moves', () => {
  const i = app({ id: '1' });
  assert.equal(dueReminders([i], { 1: i.followUpAt }, NOW).length, 0);
  assert.equal(dueReminders([i], { 1: i.followUpAt - 9 }, NOW).length, 1);
});

test('records from before the switch existed count as switched on', () => {
  const s = migrate({ items: [{ title: 'x', followUpAt: 1 }] });
  assert.equal(s.items[0].remind, true);
  assert.equal(addApplication(emptyState(), { title: 'x', remind: false }).item.remind, false);
});

test('message names the job', () => {
  assert.match(notificationFor(app()).message, /Dev at Acme/);
});

function deps({ enabled, items }) {
  const log = { notes: [], sent: {} };
  return { log, d: {
    load: async () => ({ items }), loadSettings: async () => ({ enabled }), loadSent: async () => log.sent,
    saveSent: async (v) => { log.sent = v; }, notify: async (id, n) => log.notes.push([id, n]), now: () => NOW } };
}

test('run: notifies once per date, nothing when the global switch is off', async () => {
  const items = [app({ id: '1' })];
  const off = deps({ enabled: false, items });
  assert.equal(await runReminders(off.d), 0);
  assert.equal(off.log.notes.length, 0);
  const on = deps({ enabled: true, items });
  assert.equal(await runReminders(on.d), 1);
  assert.equal(await runReminders(on.d), 0);
  assert.equal(on.log.notes.length, 1);
  assert.equal(on.log.notes[0][0], '1');
});

test('run: forgets deleted applications and moved dates', async () => {
  const { d, log } = deps({ enabled: true, items: [app({ id: '1', followUpAt: NOW + 9999 })] });
  log.sent = { 1: NOW - 5, gone: NOW - 5 };
  await runReminders(d);
  assert.deepEqual(log.sent, {});
});

test('alarm: created while on, cleared while off, safe without the permission', async () => {
  const calls = [];
  const alarms = { create: async (n, o) => calls.push(['create', n, o]), clear: async (n) => calls.push(['clear', n]) };
  await syncAlarm(alarms, true); await syncAlarm(alarms, false); await syncAlarm(undefined, true);
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['create', ALARM], ['clear', ALARM]]);
  assert.equal(calls[0][2].periodInMinutes, 60);
});

test('permission: asked for alarms and notifications, false on refusal or missing API', async () => {
  let asked;
  assert.equal(await requestPermission({ request: async (p) => { asked = p; return true; } }), true);
  assert.deepEqual(asked, PERMISSIONS);
  assert.equal(await requestPermission({ request: async () => false }), false);
  assert.equal(await requestPermission(undefined), false);
  assert.equal(await hasPermission({ contains: async () => true }), true);
});

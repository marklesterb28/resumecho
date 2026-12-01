// Follow-up reminders (docs/specs/application-tracker.md, ticket 5).
// Pure rules plus small functions that take their browser pieces (alarms, notifications,
// permissions, storage) as arguments, so tests can pass fakes. Nothing here uses a server.
import { get, set } from './store.js';

export const ALARM = 'resumecho-reminders';
export const CHECK_MINUTES = 60;
export const PERMISSIONS = { permissions: ['alarms', 'notifications'] };
const CLOSED = ['offer', 'rejected', 'withdrawn'];
const SETTINGS_KEY = 'reminderSettings';
const SENT_KEY = 'remindersSent';

/** The global switch. Off until the user turns it on, which is also when permission is asked. */
export async function loadSettings() {
  const s = await get(SETTINGS_KEY, null);
  return { enabled: s?.enabled === true };
}
export const saveSettings = (s) => set(SETTINGS_KEY, { enabled: s.enabled === true });

/** Applications whose follow-up day has come, that are open, switched on, and not yet announced for that date. */
export function dueReminders(items, sent, now) {
  return items.filter((i) => i.followUpAt !== null && i.followUpAt <= now
    && i.remind !== false && !CLOSED.includes(i.status) && sent[i.id] !== i.followUpAt);
}

export function notificationFor(item) {
  const name = [item.title, item.company].filter(Boolean).join(' at ');
  return { title: 'Time to follow up', message: `${name}: you planned to follow up today.` };
}

/** Announce what is due, once per follow-up date. deps: { load, loadSettings, loadSent, saveSent, notify, now }. Returns the count. */
export async function runReminders(deps) {
  if (!(await deps.loadSettings()).enabled) return 0;
  const now = deps.now();
  const { items } = await deps.load();
  const sent = await deps.loadSent();
  const due = dueReminders(items, sent, now);
  const next = {};
  // Forget applications that are gone or whose date moved, so a new date can notify again.
  for (const i of items) if (sent[i.id] === i.followUpAt) next[i.id] = sent[i.id];
  for (const i of due) { await deps.notify(i.id, notificationFor(i)); next[i.id] = i.followUpAt; }
  await deps.saveSent(next);
  return due.length;
}

/** Keep one repeating alarm while reminders are on, none while off. */
export async function syncAlarm(alarms, enabled) {
  if (!alarms) return;
  if (enabled) await alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: CHECK_MINUTES });
  else await alarms.clear(ALARM);
}

export const loadSent = () => get(SENT_KEY, {});
export const saveSent = (v) => set(SENT_KEY, v);

/** Ask for alarms and notifications. Call from a click. Returns true when granted. */
export async function requestPermission(perms) {
  if (!perms) return false;
  try { return Boolean(await perms.request(PERMISSIONS)); } catch { return false; }
}
export async function hasPermission(perms) {
  if (!perms) return false;
  try { return Boolean(await perms.contains(PERMISSIONS)); } catch { return false; }
}

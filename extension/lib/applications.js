// Application tracker data (docs/specs/application-tracker.md, ticket 1). Pure functions over
// a state object { version, items }: nothing here touches the page or the network. Only load()
// and save() at the bottom touch storage, through lib/store.js.
import { get, set } from './store.js';

export const STATUSES = ['saved', 'applied', 'interview', 'offer', 'rejected', 'withdrawn'];
const CLOSED = ['offer', 'rejected', 'withdrawn'];
const VERSION = 1;
const DAY = 86400000;
const FOLLOW_UP_DAYS = 7;
// Fields a caller may change; id and savedAt are never changed after creation.
const EDITABLE = ['title', 'company', 'site', 'url', 'status', 'appliedAt', 'followUpAt',
  'tailoredVersionId', 'adText', 'notes', 'contacts', 'remind'];

export const emptyState = () => ({ version: VERSION, items: [] });

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (Number.isFinite(v) ? v : null);
const checkStatus = (s) => {
  if (!STATUSES.includes(s)) throw new Error(`Unknown status "${s}"`);
  return s;
};
const newId = () => globalThis.crypto?.randomUUID?.() ?? `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function cleanContacts(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({ name: text(c.name), role: text(c.role), email: text(c.email) }));
}

function normalize(raw, now) {
  return {
    id: text(raw.id) || newId(),
    title: text(raw.title),
    company: text(raw.company),
    site: text(raw.site),
    url: text(raw.url),
    status: STATUSES.includes(raw.status) ? raw.status : 'saved',
    savedAt: num(raw.savedAt) ?? now,
    appliedAt: num(raw.appliedAt),
    followUpAt: num(raw.followUpAt),
    tailoredVersionId: text(raw.tailoredVersionId) || null,
    adText: typeof raw.adText === 'string' ? raw.adText : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    contacts: cleanContacts(raw.contacts),
    remind: raw.remind !== false,
    updatedAt: num(raw.updatedAt) ?? now,
  };
}

/** Make any stored value a valid state: bad data becomes empty, bad rows are dropped. */
export function migrate(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return emptyState();
  const items = raw.items
    .filter((i) => i && typeof i === 'object' && !Array.isArray(i))
    .map((i) => normalize(i, now));
  return { version: VERSION, items };
}

export function addApplication(state, fields, now = Date.now()) {
  if (!text(fields?.title) && !text(fields?.company)) throw new Error('An application needs a title or company');
  if (fields.status !== undefined) checkStatus(fields.status);
  const item = normalize({ ...fields, id: undefined, savedAt: now, updatedAt: now }, now);
  return { state: { ...state, items: [...state.items, item] }, item };
}

export function updateApplication(state, id, patch, now = Date.now()) {
  const at = state.items.findIndex((i) => i.id === id);
  if (at < 0) throw new Error(`Application ${id} not found`);
  if (patch.status !== undefined) checkStatus(patch.status);
  const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => EDITABLE.includes(k)));
  const items = state.items.slice();
  items[at] = normalize({ ...state.items[at], ...allowed, updatedAt: now }, now);
  return { ...state, items };
}

export function removeApplication(state, id) {
  return { ...state, items: state.items.filter((i) => i.id !== id) };
}

/** Change status. "applied" stamps the date once and suggests a follow-up a week out (only if none is set); a closing status clears the follow-up. */
export function setStatus(state, id, status, now = Date.now()) {
  checkStatus(status);
  const cur = state.items.find((i) => i.id === id);
  if (!cur) throw new Error(`Application ${id} not found`);
  const patch = { status };
  if (status === 'applied') {
    if (cur.appliedAt === null) patch.appliedAt = now;
    if (cur.followUpAt === null) patch.followUpAt = (cur.appliedAt ?? now) + FOLLOW_UP_DAYS * DAY;
  }
  if (CLOSED.includes(status)) patch.followUpAt = null;
  return updateApplication(state, id, patch, now);
}

const CSV_COLUMNS = ['title', 'company', 'site', 'url', 'status', 'savedAt', 'appliedAt', 'followUpAt', 'notes'];
const DATE_COLUMNS = ['savedAt', 'appliedAt', 'followUpAt'];

function cell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  // A cell starting with = + - @ would run as a formula in a spreadsheet: a leading ' defuses it.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(items) {
  const rows = items.map((i) => CSV_COLUMNS.map((c) => (
    DATE_COLUMNS.includes(c) ? (i[c] === null ? '' : new Date(i[c]).toISOString().slice(0, 10)) : cell(i[c])
  )).join(','));
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n');
}

export const toJSON = (state) => JSON.stringify(state, null, 2);

const KEY = 'applications';
export async function load() { return migrate(await get(KEY)); }
export async function save(state) { await set(KEY, state); }

/** Filter and sort for the list. opts: { status ('' = all), q (search text), sort ('updated'|'followUp'|'company') }. */
export function filterApplications(items, { status = '', q = '', sort = 'updated' } = {}) {
  const needle = q.trim().toLowerCase();
  const out = items.filter((i) => (!status || i.status === status)
    && (!needle || [i.title, i.company, i.notes, i.site].some((t) => t.toLowerCase().includes(needle))));
  const by = {
    updated: (a, b) => b.updatedAt - a.updatedAt,
    // Soonest follow-up first; applications with none go last.
    followUp: (a, b) => (a.followUpAt ?? Infinity) - (b.followUpAt ?? Infinity),
    company: (a, b) => a.company.localeCompare(b.company),
  }[sort] || (() => 0);
  return out.sort(by);
}

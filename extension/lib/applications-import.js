// Application tracker CSV import (docs/specs/application-tracker.md, ticket 6). Pure functions:
// parse the file, guess which column is which field, build a preview that flags bad rows and
// duplicates, then turn the rows the user kept into a new state. Nothing here touches storage.
import { STATUSES, migrate } from './applications.js';

export const MAX_ROWS = 2000;
// Fields a CSV column can fill, in the order the mapping screen lists them.
export const IMPORT_FIELDS = [
  ['title', 'Job title'], ['company', 'Company'], ['site', 'Site'], ['url', 'Link to the ad'],
  ['status', 'Status'], ['savedAt', 'Date saved'], ['appliedAt', 'Date applied'],
  ['followUpAt', 'Follow-up date'], ['notes', 'Notes'],
];
const DATE_FIELDS = ['savedAt', 'appliedAt', 'followUpAt'];

// Header words (lower-case, letters and digits only) that point at each field.
const ALIASES = {
  title: ['title', 'jobtitle', 'position', 'role', 'job', 'positiontitle'],
  company: ['company', 'employer', 'organization', 'organisation', 'companyname'],
  site: ['site', 'source', 'board', 'website', 'platform', 'foundon', 'jobboard'],
  url: ['url', 'link', 'joburl', 'adurl', 'joblink', 'posting', 'adlink'],
  status: ['status', 'stage', 'state', 'progress', 'outcome'],
  savedAt: ['savedat', 'saved', 'datesaved', 'created', 'createdat', 'added', 'dateadded'],
  appliedAt: ['appliedat', 'applied', 'dateapplied', 'applieddate', 'applicationdate', 'date'],
  followUpAt: ['followupat', 'followup', 'followupdate', 'datefollowup', 'reminder', 'nextstep'],
  notes: ['notes', 'note', 'comments', 'comment', 'description', 'details'],
};
const STATUS_WORDS = {
  saved: 'saved', wishlist: 'saved', bookmarked: 'saved', interested: 'saved', todo: 'saved',
  applied: 'applied', submitted: 'applied', sent: 'applied',
  interview: 'interview', interviewing: 'interview', interviews: 'interview', screening: 'interview', phonescreen: 'interview',
  offer: 'offer', offered: 'offer', accepted: 'offer',
  rejected: 'rejected', declined: 'rejected', denied: 'rejected', noresponse: 'rejected', ghosted: 'rejected',
  withdrawn: 'withdrawn', withdrew: 'withdrawn', cancelled: 'withdrawn', canceled: 'withdrawn',
};

const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Split CSV text into rows of cells. Handles quotes, doubled quotes, newlines inside quotes, a BOM, and , ; or tab separators. */
export function parseCSV(input) {
  let src = String(input ?? '').replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0];
  // Pick the separator that shows up most in the header line (outside quotes is close enough here).
  const sep = [',', ';', '\t'].map((c) => [c, first.split(c).length - 1]).sort((a, b) => b[1] - a[1])[0];
  const delim = sep[1] > 0 ? sep[0] : ',';
  const rows = [];
  let row = []; let cur = ''; let quoted = false; let any = false;
  const endCell = () => { row.push(cur); cur = ''; };
  const endRow = () => { endCell(); if (any || row.some((c) => c !== '')) rows.push(row); row = []; any = false; };
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false; } else cur += ch;
    } else if (ch === '"' && cur === '') { quoted = true; any = true; } else if (ch === delim) { endCell(); any = true; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      endRow();
    } else { cur += ch; }
  }
  if (cur !== '' || row.length || any) endRow();
  return rows;
}

/** Guess which field each column holds. Returns an array the same length as headers: a field name or ''. Each field is used once. */
export function suggestMapping(headers) {
  const used = new Set();
  const out = headers.map(() => '');
  // Exact field names first so "applied" does not beat "appliedAt" by accident.
  headers.forEach((hd, i) => {
    const key = squash(hd);
    const f = Object.keys(ALIASES).find((k) => ALIASES[k].includes(key) && !used.has(k));
    if (f) { out[i] = f; used.add(f); }
  });
  return out;
}

/** Undo the export's formula guard: a leading ' before = + - @ was added on export. */
const unguard = (s) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** Read a date cell to a timestamp at noon local time. ISO (2026-12-01) first; d/m/y only when the day is over 12, else m/d/y. Returns undefined when it is blank, NaN when unreadable. */
export function parseDate(s) {
  const v = String(s ?? '').trim();
  if (!v) return undefined;
  let y; let m; let d;
  let t = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (t) [, y, m, d] = t;
  else if ((t = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v))) {
    y = t[3];
    if (Number(t[1]) > 12) { d = t[1]; m = t[2]; } else { m = t[1]; d = t[2]; }
  } else {
    const p = Date.parse(v);
    return Number.isNaN(p) ? NaN : new Date(new Date(p).getFullYear(), new Date(p).getMonth(), new Date(p).getDate(), 12).getTime();
  }
  const dt = new Date(Number(y), Number(m) - 1, Number(d), 12);
  if (dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) return NaN;
  return dt.getTime();
}

const dupKey = (i) => `${i.title.toLowerCase()}|${i.company.toLowerCase()}`;

/**
 * Build the preview. rows = parsed CSV without the header; mapping = one field name or '' per column;
 * existing = items already saved. Each result: { line, fields, errors[], warnings[], duplicate, include }.
 * errors: the row cannot be imported. warnings: imported with something blanked or defaulted.
 * duplicate: same link, or same title and company, as a saved application or an earlier row. Duplicates start unticked.
 */
export function buildPreview(rows, mapping, existing = []) {
  const seenUrl = new Set(existing.map((i) => i.url.toLowerCase()).filter(Boolean));
  const seenKey = new Set(existing.filter((i) => i.title || i.company).map(dupKey));
  return rows.slice(0, MAX_ROWS).map((cells, n) => {
    const fields = {}; const errors = []; const warnings = [];
    mapping.forEach((f, c) => {
      if (!f || fields[f] !== undefined) return;
      const raw = unguard(String(cells[c] ?? '').trim());
      if (DATE_FIELDS.includes(f)) {
        const ts = parseDate(raw);
        if (Number.isNaN(ts)) warnings.push(`Could not read the date "${raw}" in ${IMPORT_FIELDS.find(([k]) => k === f)[1]}; left blank`);
        else if (ts !== undefined) fields[f] = ts;
      } else if (f === 'status') {
        if (raw) {
          const st = STATUS_WORDS[squash(raw)] || (STATUSES.includes(raw.toLowerCase()) ? raw.toLowerCase() : null);
          if (st) fields.status = st; else warnings.push(`Unknown status "${raw}"; set to Saved`);
        }
      } else fields[f] = raw;
    });
    if (!fields.title && !fields.company) errors.push('No job title or company');
    if (fields.url && !/^https?:\/\//i.test(fields.url)) { warnings.push('Link does not start with http(s); left blank'); delete fields.url; }
    let duplicate = false;
    if (!errors.length) {
      const probe = { title: fields.title || '', company: fields.company || '', url: fields.url || '' };
      duplicate = (probe.url && seenUrl.has(probe.url.toLowerCase())) || seenKey.has(dupKey(probe));
      if (probe.url) seenUrl.add(probe.url.toLowerCase());
      seenKey.add(dupKey(probe));
    }
    return { line: n + 2, fields, errors, warnings, duplicate, include: !errors.length && !duplicate };
  });
}

/** Add every preview row with include set and no errors. Keeps dates from the file (so an exported CSV round-trips). Returns { state, added }. */
export function applyImport(state, preview, now = Date.now()) {
  const chosen = preview.filter((r) => r.include && !r.errors.length);
  const fresh = chosen.map((r) => ({ ...r.fields, id: undefined, updatedAt: now }));
  return { state: migrate({ items: [...state.items, ...fresh] }, now), added: chosen.length };
}

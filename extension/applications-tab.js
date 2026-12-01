// The Applications tab: list or board, filters, add/edit form, CSV/JSON export.
// Data and rules live in lib/applications.js; this file only draws and calls it.
import { h, toast, chip } from './ui.js';
import * as A from './lib/applications.js';
import { prefillFromAd } from './lib/ad-prefill.js';
import { reminderPanel } from './reminders-ui.js';
import { importPanel } from './applications-import-ui.js';
import { weeklySummary, adTextUsage, pruneAdText } from './lib/weekly-summary.js';

const view = { mode: 'list', status: '', q: '', sort: 'updated', editing: null, state: null };

const KIND = { saved: 'info', applied: 'info', interview: 'warn', offer: 'ok', rejected: 'bad', withdrawn: 'bad' };
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const parseDay = (s) => (s ? Date.parse(`${s}T12:00:00`) : null);
const label = (s) => s[0].toUpperCase() + s.slice(1);

function download(name, mime, body) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** ctx: { el, versions, printVersion(v) } where versions are the saved tailored versions. */
export async function drawApplications(ctx) {
  // Always re-read: the Save this job button on a site adds to the list while this tab is open, and
  // a stale copy here would hide that job and then overwrite it on the next edit.
  view.state = await A.load();
  const draw = () => paint(ctx, draw);
  draw();
}

async function commit(next, draw) {
  view.state = next;
  await A.save(next);
  draw();
}

async function paint(ctx, draw) {
  const reminders = await reminderPanel(draw);
  const { el } = ctx;
  const items = view.state.items;
  el.replaceChildren(
    h('h2', {}, 'Applications'),
    h('p', { class: 'lead' }, 'Keep track of where you applied, which resume you sent and when to follow up. Everything stays on this computer; you change the status yourself.'),
    toolbar(ctx, draw),
    reminders,
    ...(items.length ? [summaryPanel(draw)] : []),
    ...(view.editing ? [form(ctx, draw)] : []),
    ...(view.importing ? [importPanel({ state: view.state, onDone: async (next) => { view.importing = false; if (next) await commit(next, draw); else draw(); } })] : []),
    items.length ? (view.mode === 'board' ? board(ctx, draw) : list(ctx, draw))
      : h('div', { class: 'panel empty' }, h('h3', { style: 'margin-top:0' }, 'No applications yet'),
        h('p', {}, 'This is your list of jobs you applied for, with dates and reminders to follow up. Press "Add application" above to add your first one.')),
  );
}

function toolbar(ctx, draw) {
  const sel = (opts, value, onchange, aria) => h('select', { 'aria-label': aria, onchange: (e) => onchange(e.target.value) },
    opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  return h('div', { class: 'panel row' },
    h('button', { class: 'primary', onclick: () => { view.editing = { isNew: true }; draw(); } }, 'Add application'),
    h('input', { type: 'search', placeholder: 'Search title, company, notes', 'aria-label': 'Search', value: view.q,
      oninput: (e) => { view.q = e.target.value; clearTimeout(view.t); view.t = setTimeout(() => { draw(); document.querySelector('input[type=search]')?.focus(); }, 250); } }),
    sel([['', 'All statuses'], ...A.STATUSES.map((s) => [s, label(s)])], view.status, (v) => { view.status = v; draw(); }, 'Status filter'),
    sel([['updated', 'Recently changed'], ['followUp', 'Follow-up date'], ['company', 'Company']], view.sort, (v) => { view.sort = v; draw(); }, 'Sort'),
    sel([['list', 'List'], ['board', 'Board']], view.mode, (v) => { view.mode = v; draw(); }, 'View'),
    h('span', { class: 'spacer' }),
    h('button', { onclick: () => { view.importing = true; draw(); } }, 'Import CSV'),
    h('button', { onclick: () => download('applications.csv', 'text/csv', A.toCSV(view.state.items)) }, 'Export CSV'),
    h('button', { onclick: () => download('applications.json', 'application/json', A.toJSON(view.state)) }, 'Backup JSON'));
}

function summaryPanel(draw) {
  const s = weeklySummary(view.state);
  const ad = adTextUsage(view.state);
  const stat = (n, text) => h('div', { style: 'min-width:110px' }, h('div', { style: 'font-size:1.6em;font-weight:600' }, String(n)), h('div', { class: 'small muted' }, text));
  const names = (list) => list.slice(0, 5).map((i) => i.title || i.company).join(', ') + (list.length > 5 ? `, and ${list.length - 5} more` : '');
  const kb = Math.max(1, Math.round(ad.chars / 1024));
  return h('div', { class: 'panel' },
    h('h3', { style: 'margin-top:0' }, 'Your week'),
    h('div', { class: 'row', style: 'gap:18px;flex-wrap:wrap' },
      stat(s.applied[7], 'applied, last 7 days'),
      stat(s.applied[30], 'applied, last 30 days'),
      stat(s.moved[7].replies, 'replies, last 7 days'),
      stat(s.moved[30].interviews, 'interviews, last 30 days'),
      stat(s.moved[30].offers, 'offers, last 30 days')),
    h('div', { class: 'row', style: 'margin-top:8px' }, A.STATUSES.map((st) => chip(`${label(st)} ${s.byStatus[st] || 0}`, KIND[st]))),
    s.followUpsDue.length ? h('p', { class: 'small' }, h('strong', {}, `Follow-ups due (${s.followUpsDue.length}): `), names(s.followUpsDue)) : h('p', { class: 'small muted' }, 'No follow-ups due.'),
    s.stale.length ? h('p', { class: 'small' }, h('strong', {}, `No change in 14+ days (${s.stale.length}): `), names(s.stale)) : null,
    h('p', { class: 'small muted', title: 'Replies and interviews count applications now at that status that changed in the window.' },
      'Replies, interviews and offers count applications that reached that status in the window, based on when each was last changed.'),
    h('div', { class: 'row' },
      h('span', { class: 'small muted' }, ad.count ? `${ad.count} saved job ad${ad.count === 1 ? '' : 's'}, about ${kb} KB, stored on this computer.` : 'No job ads saved.'),
      ad.count ? h('button', { onclick: async () => {
        const { state, removed } = pruneAdText(view.state);
        if (!removed) { toast('No saved ads on finished applications (rejected or withdrawn).'); return; }
        if (!confirm(`Delete the saved ad text from ${removed} rejected or withdrawn application${removed === 1 ? '' : 's'}? Titles, notes and dates stay.`)) return;
        await commit(state, draw);
        toast(`Removed ad text from ${removed}.`);
      } }, 'Delete saved ads of finished applications') : null));
}

function statusPicker(item, draw) {
  return h('select', { 'aria-label': `Status of ${item.title || item.company}`,
    onchange: (e) => commit(A.setStatus(view.state, item.id, e.target.value), draw) },
  A.STATUSES.map((s) => h('option', { value: s, selected: s === item.status }, label(s))));
}

function summary(item) {
  return [item.company, item.site, item.appliedAt ? `applied ${day(item.appliedAt)}` : `saved ${day(item.savedAt)}`].filter(Boolean).join(' · ');
}

function followUp(item) {
  if (!item.followUpAt) return null;
  const late = item.followUpAt < Date.now() && !['offer', 'rejected', 'withdrawn'].includes(item.status);
  return chip(`follow up ${day(item.followUpAt)}`, late ? 'bad' : 'info');
}

function actions(item, ctx, draw) {
  const v = ctx.versions.find((x) => x.createdAt === item.tailoredVersionId);
  return h('div', { class: 'row' },
    item.url ? h('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open ad') : null,
    v ? h('button', { onclick: () => ctx.printVersion(v) }, 'Open resume sent') : null,
    h('button', { onclick: () => { view.editing = item; draw(); } }, 'Edit'),
    h('button', { onclick: () => { if (confirm(`Delete "${item.title || item.company}"?`)) commit(A.removeApplication(view.state, item.id), draw); } }, 'Delete'));
}

function list(ctx, draw) {
  const rows = A.filterApplications(view.state.items, view);
  if (!rows.length) return h('div', { class: 'panel' }, h('p', {}, 'Nothing matches that filter.'));
  return h('div', {}, rows.map((i) => h('div', { class: 'panel' },
    h('div', { class: 'row' },
      h('strong', {}, i.title || i.company), chip(label(i.status), KIND[i.status]), followUp(i),
      h('span', { class: 'spacer' }), statusPicker(i, draw)),
    h('div', { class: 'small muted' }, summary(i)),
    i.notes ? h('p', { class: 'small' }, i.notes) : null,
    actions(i, ctx, draw))));
}

function board(ctx, draw) {
  const rows = A.filterApplications(view.state.items, { ...view, status: '' });
  return h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;align-items:start' },
    A.STATUSES.map((s) => h('div', { class: 'panel' },
      h('h3', { style: 'margin-top:0' }, `${label(s)} (${rows.filter((i) => i.status === s).length})`),
      rows.filter((i) => i.status === s).map((i) => h('div', { class: 'field' },
        h('strong', {}, i.title || i.company), h('div', { class: 'small muted' }, summary(i)),
        followUp(i), h('div', { class: 'row', style: 'margin-top:6px' }, statusPicker(i, draw), h('button', { onclick: () => { view.editing = i; draw(); } }, 'Edit')))))));
}

/** Guess title, company, site and link from the pasted ad, into empty boxes only. */
function fillFromAd(root) {
  const guess = prefillFromAd(root.elements.adText.value);
  let filled = 0;
  for (const [name, value] of Object.entries(guess)) {
    const box = root.elements[name];
    if (value && !box.value.trim()) { box.value = value; filled++; }
  }
  toast(filled ? `Filled ${filled} field${filled === 1 ? '' : 's'}. Check them before saving.` : 'Nothing new to fill in.');
}

function form(ctx, draw) {
  const cur = view.editing;
  const f = (name, text, attrs = {}) => h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, text),
    h('input', { name, style: 'width:100%', value: cur[name] ?? '', ...attrs }));
  const err = h('div', { class: 'note bad', role: 'alert', hidden: true });
  const root = h('form', { class: 'panel', onsubmit: (e) => e.preventDefault() },
    h('h3', { style: 'margin-top:0' }, cur.isNew ? 'Add application' : 'Edit application'),
    h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, 'Paste the job ad (optional). It is saved with the application.'),
      h('textarea', { name: 'adText', rows: 4, style: 'width:100%' }, cur.adText || '')),
    h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('button', { type: 'button', onclick: () => fillFromAd(root) }, 'Fill from ad'),
      h('span', { class: 'small muted' }, 'Fills title, company, site and link only where they are empty. Check them before saving.')),
    f('title', 'Job title'), f('company', 'Company'), f('site', 'Site (where you found it)'), f('url', 'Link to the ad', { type: 'url' }),
    h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, 'Status'),
      h('select', { name: 'status' }, A.STATUSES.map((s) => h('option', { value: s, selected: s === (cur.status || 'saved') }, label(s))))),
    f('followUpAt', 'Follow up on', { type: 'date', value: day(cur.followUpAt) }),
    h('label', { style: 'display:block;margin-bottom:8px' }, h('input', { type: 'checkbox', name: 'remind', checked: cur.remind !== false }), ' Remind me on that day'),
    h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, 'Resume you sent'),
      h('select', { name: 'tailoredVersionId' }, [h('option', { value: '' }, 'None / master profile'),
        ...ctx.versions.map((v) => h('option', { value: v.createdAt, selected: v.createdAt === cur.tailoredVersionId }, `${v.jobTitle} · ${v.createdAt.slice(0, 10)}`))])),
    h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, 'Notes'),
      h('textarea', { name: 'notes', rows: 3, style: 'width:100%' }, cur.notes || '')),
    err,
    h('div', { class: 'row' },
      h('button', { class: 'primary', type: 'button', onclick: async () => {
        const v = Object.fromEntries(new FormData(root));
        const fields = { ...v, remind: v.remind === 'on', followUpAt: parseDay(v.followUpAt), tailoredVersionId: v.tailoredVersionId || null };
        try {
          let next;
          if (cur.isNew) {
            const added = A.addApplication(view.state, { ...fields, followUpAt: null });
            next = added.state;
            if (fields.status !== 'saved') next = A.setStatus(next, added.item.id, fields.status);
            // A date the user typed wins over the suggested follow-up; blank keeps the suggestion.
            if (fields.followUpAt) next = A.updateApplication(next, added.item.id, { followUpAt: fields.followUpAt });
          } else {
            next = A.updateApplication(view.state, cur.id, { ...fields, status: cur.status });
            if (fields.status !== cur.status) next = A.setStatus(next, cur.id, fields.status);
            // On a status change, keep what the status suggested unless the user picked a new date.
            if (fields.status === cur.status || (fields.followUpAt && fields.followUpAt !== parseDay(day(cur.followUpAt)))) next = A.updateApplication(next, cur.id, { followUpAt: fields.followUpAt });
          }
          view.editing = null;
          await commit(next, draw);
          toast('Saved.');
        } catch (e) { err.textContent = e.message; err.hidden = false; }
      } }, 'Save'),
      h('button', { type: 'button', onclick: () => { view.editing = null; draw(); } }, 'Cancel')));
  return root;
}

// Missing-data report and date choice controls for the app pages (ticket 05).
import { h, chip } from './ui.js';
import { missingReport } from './lib/missing.js';
import { DATE_CHOICES, datesFor } from './lib/date-detail.js';
import { workKey } from './lib/profile.js';
import { gapFix } from './lib/gap-fix.js';

// The master-profile input a gap belongs to, when the profile form has one for it.
function profilePath(profile, gap) {
  const m = /^work:/.test(gap.entry) ? (profile.work || []).findIndex((w) => gap.entry === workKey(w)) : -1;
  if (m < 0) return null;
  const field = gap.key.slice(gap.entry.length + 1);
  return field === 'start' ? `work.${m}.startDate` : `work.${m}.position`;
}

// Open the Profile tab and put the cursor in the input the gap points at.
export function openAtField(profile, gap) {
  const path = profilePath(profile, gap);
  if (location.hash === '#profile') location.hash = ''; // force a redraw of the tab
  location.hash = 'profile';
  setTimeout(() => {
    const el = path && document.querySelector(`[data-path="${path}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
  }, 150);
}

// Date choice select. site = null edits the default for every site.
export function dateSelect(settings, site, onChange) {
  const value = site ? datesFor(settings, site) : (settings.dates || 'month-year');
  return h('select', {
    'aria-label': site ? 'Date detail for this site' : 'Date detail for every site',
    onchange: (e) => {
      if (site) (settings.datesBySite ||= {})[site] = e.target.value;
      else settings.dates = e.target.value;
      onChange();
    },
  }, DATE_CHOICES.map((c) => h('option', { value: c.id, selected: c.id === value }, c.label)));
}

// The report panel: one block per site, entries inside, each gap with a button to its profile field.
export function reportPanel(profile, settings, onApply) {
  const rep = missingReport(profile, settings);
  const panel = h('div', { class: 'panel', id: 'missing-report' }, h('h3', { style: 'margin:0 0 .4rem' }, 'Missing before you fill'));
  if (!rep.length) {
    panel.append(h('p', { class: 'small muted' }, 'Nothing missing for the sites you are signed in to.'));
    return panel;
  }
  panel.append(h('p', { class: 'small muted' }, 'These are asked for by the site and not in your master profile. A required gap is left empty and that step stays on fill-and-you-save. An optional gap is skipped. Resumecho never makes up a value.'));
  for (const s of rep) {
    panel.append(h('div', { class: 'row' }, h('strong', {}, s.siteName),
      s.required ? chip(`${s.required} required`, 'bad') : null,
      s.optional ? chip(`${s.optional} optional`, 'info') : null));
    panel.append(...gapSections(profile, s.entries.flatMap((e) => e.items), onApply));
  }
  return panel;
}

// One gap as a note that opens in place: what is missing, why, an input (a suggestion is marked
// as the app's and is only written when the user presses Confirm). No jump to another tab.
export function gapNote(profile, g, onApply) {
  const cls = g.required ? 'note bad' : 'note';
  const fix = gapFix(profile, g);
  if (!fix) {
    return h('div', { class: cls }, g.reason, ' ', h('button', { class: 'small', onclick: () => openAtField(profile, g) }, 'Open in master profile'));
  }
  let value = fix.suggestion || '';
  const input = fix.input === 'select'
    ? h('select', { 'aria-label': fix.title, onchange: (e) => { value = e.target.value; } },
      h('option', { value: '' }, 'Choose…'),
      fix.options.map((o) => h('option', { value: o, selected: o === value }, o)))
    : h('input', { type: fix.input, value, 'aria-label': fix.title, oninput: (e) => { value = e.target.value; } });
  const confirm = h('button', { class: 'small primary', onclick: () => {
    if (!value) return;
    fix.apply(value);
    onApply?.();
  } }, 'Confirm and save to profile');
  return h('details', { class: cls },
    h('summary', {}, g.reason, ' ', h('span', { class: 'small muted' }, '(click to fix here)')),
    h('p', { class: 'small tight' }, fix.why),
    fix.suggestion ? h('p', { class: 'small tight' }, chip('Suggested by Resumecho', 'info'), ' ', fix.suggestionWhy, ' It is not in your resume until you confirm.') : null,
    h('div', { class: 'row' }, h('span', { class: 'small' }, `${fix.title}:`), input, confirm));
}

const TYPE_FIELDS = ['employmentType', 'locationType'];
const fieldOfGap = (g) => g.key.slice(g.entry.length + 1);

// A select that marks the app's suggestion. Returns { el, get }.
function typeSelect(fix, label) {
  let value = fix.suggestion || '';
  const el = h('select', { 'aria-label': label, onchange: (e) => { value = e.target.value; } },
    h('option', { value: '' }, 'Choose…'),
    fix.options.map((o) => h('option', { value: o, selected: o === value }, o === fix.suggestion ? `${o} (suggested)` : o)));
  return { el, get: () => value };
}

// Every job missing an employment type or location type, in one block: a row per job with two
// dropdowns and one Confirm, plus "Apply to all jobs" for each dropdown. Nothing is written
// until a button is pressed.
function jobTypeBlock(profile, gaps, onApply) {
  const jobs = new Map();
  for (const g of gaps) {
    const fix = gapFix(profile, g);
    if (!fix) continue;
    const job = jobs.get(g.entry) || { label: g.group || g.entry, fixes: {} };
    job.fixes[fieldOfGap(g)] = fix;
    jobs.set(g.entry, job);
  }
  const box = h('div', { class: 'panel gapgroup' });
  const rows = [...jobs.values()].map((j) => ({ j, sel: Object.fromEntries(Object.entries(j.fixes).map(([k, fx]) => [k, typeSelect(fx, `${fx.title} for ${j.label}`)])) }));
  const write = (r, only) => {
    for (const k of only || TYPE_FIELDS) { const v = r.sel[k]?.get(); if (v) r.j.fixes[k].apply(v); }
  };
  const first = rows[0];
  const all = {};
  const allRow = h('div', { class: 'row' }, h('strong', {}, 'All jobs'), TYPE_FIELDS.map((k) => {
    const fx = first?.j.fixes[k] || rows.find((r) => r.j.fixes[k])?.j.fixes[k];
    if (!fx) return null;
    all[k] = typeSelect(fx, `${fx.title} for all jobs`);
    return h('span', { class: 'row' }, h('span', { class: 'small' }, `${fx.title}:`), all[k].el,
      h('button', { class: 'small', onclick: () => {
        const v = all[k].get();
        if (!v) return;
        for (const r of rows) r.j.fixes[k]?.apply(v);
        onApply?.();
      } }, 'Apply to all jobs'));
  }));
  box.append(h('h4', { style: 'margin:0 0 .3rem' }, `Jobs: employment type and location type (${rows.length})`),
    h('p', { class: 'small muted tight' }, 'LinkedIn asks for both on every job. Both are optional. Suggested values are a guess by Resumecho, not your data: nothing is saved to your profile until you press a button.'),
    allRow);
  for (const r of rows) {
    box.append(h('div', { class: 'row gaprow' }, h('strong', { class: 'gapjob' }, r.j.label),
      TYPE_FIELDS.map((k) => r.sel[k] ? h('label', { class: 'small' }, `${r.j.fixes[k].title} `, r.sel[k].el) : null),
      h('button', { class: 'small primary', onclick: () => { write(r); onApply?.(); } }, 'Confirm')));
  }
  return box;
}

function section(title, hint, children) {
  return h('div', { class: 'gapsection' }, h('h4', { style: 'margin:.6rem 0 .2rem' }, title), hint ? h('p', { class: 'small muted tight' }, hint) : null, children);
}

// A site's gaps in sections: what must be fixed first, then jobs' two optional types as one
// block, then other optional details.
export function gapSections(profile, gaps, onApply) {
  const isType = (g) => g.entry.startsWith('work:') && TYPE_FIELDS.includes(fieldOfGap(g)) && gapFix(profile, g);
  const types = gaps.filter(isType);
  const rest = gaps.filter((g) => !isType(g));
  const required = rest.filter((g) => g.required);
  const optional = rest.filter((g) => !g.required);
  const out = [];
  if (required.length) out.push(section('Needed before it can be saved', 'Left empty, these steps stay on fill-and-you-save.', required.map((g) => gapNote(profile, g, onApply))));
  if (types.length) out.push(section('Jobs', null, [jobTypeBlock(profile, types, onApply)]));
  if (optional.length) out.push(section('Optional details', 'Skipped unless you fill them in.', optional.map((g) => gapNote(profile, g, onApply))));
  return out;
}

// Gaps for one site, for the open site panel and the toolbar popup.
export function gapNotes(profile, gaps, onApply) {
  return gapSections(profile, gaps, onApply);
}

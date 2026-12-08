// The app page: sync checklist and fields, tailoring, advice (linter), profile, about.
import { h, toast, copy, chip } from './ui.js';
import * as store from './lib/store.js';
import { mountToggles } from './lib/theme.js';
import { SITES, SITE_IDS } from './lib/sites.js';
import { render } from './lib/renderers.js';
import { diff, wordDiff, snapshot } from './lib/diff.js';

const localDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
import { lint, RULES } from './lib/lint.js';
import { matchAd } from './lib/match.js';
import { bareUrl, adTextFromHtml } from './lib/ad-url.js';
import { suggestTailoring, applyTailoring } from './lib/tailor.js';
import { validate, siteSettings } from './lib/profile.js';
import { resumeElement } from './lib/resume.js';
import { importFile, importText, ACCEPT } from './lib/import/index.js';
import { reviewScreen } from './review.js';
import { profileForm } from './profile-form.js';
import { copyPromptPanel } from './copy-prompt.js';
import { buildPrompt } from './lib/prompt.js';
import { workKey } from './lib/profile.js';
import { SKILLS, SKILLS_CREDITS } from './data/skills.js';
import * as access from './lib/site-access.js';
import { planRun, currentStep } from './lib/run.js';
import { datesFor } from './lib/date-detail.js';
import { reportPanel, dateSelect, gapNotes } from './missing-ui.js';
import { drawApplications } from './applications-tab.js';
import { welcomeScreen } from './welcome.js';
import { shouldShowWelcome } from './lib/welcome.js';
import { tourBar } from './tour.js';
import { checklistBar, emptyState } from './checklist.js';
import { checklist } from './lib/checklist.js';
import { siteHelp } from './lib/site-help.js';
import { noticeFor, isAccepted, acceptNotice, stopAuto, effectiveMode } from './lib/auto.js';
import { shouldStartTour, tourView, nextStep, prevStep } from './lib/tour.js';

const S = {
  noticeSite: null, // the site whose automatic-mode risk notice is showing
  profile: null,
  snapshots: {},
  settings: { modes: {}, signedIn: {}, muted: [] },
  versions: [],
  selectedSite: 'linkedin',
  onlyChanged: false,
  ad: '',
  match: null,
  tailorOpts: { order: true, hideQuiet: false },
  review: null,
  editDraft: null, // unsaved edits carried across the Form / Text box switch
  cpRole: null, // Advice tab: index of the role being rewritten with a chatbot
  cpTailor: false, // Tailor tab: chatbot panel open
  tailorAI: null, // Tailor tab: { summary, rewrites } accepted from a chatbot answer
  flash: null, // a message shown at the top of the next tab drawn (e.g. "Profile saved from x.json")
  tour: null, // guided tour step (0-based) while it is open
  access: {}, // site id -> true when the inline Fill button is allowed on that site
};

async function loadAccess() {
  for (const id of SITE_IDS) S.access[id] = await access.hasAccess(id);
}

const save = (key) => store.set(key, S[key]);
const modeOf = (id) => effectiveMode(S.settings, id);
const editUrl = (id) => siteSettings(S.profile, id).editUrl || SITES[id].editUrl;

// ---- tabs ---------------------------------------------------------------------

const drawApps = () => drawApplications({
  el: section('applications'),
  versions: S.versions,
  printVersion: (v) => printResume(applyTailoring(S.profile, v)),
});
const TABS = { sync: drawSync, tailor: drawTailor, applications: drawApps, profile: drawProfile, about: drawAbout };

function showTab(name) {
  if (name === 'lint') name = 'profile'; // Advice now lives on the Profile tab
  if (!TABS[name]) name = 'sync';
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const sec of document.querySelectorAll('.tab')) sec.hidden = sec.id !== `tab-${name}`;
  if (!S.profile && name !== 'profile' && name !== 'about' && name !== 'applications') { drawChrome(); return drawNoProfile(name); }
  TABS[name]();
  drawChrome();
  if (S.flash) {
    const msg = S.flash;
    S.flash = null;
    document.getElementById(`tab-${name}`).prepend(h('div', { class: 'note ok', role: 'status' }, msg,
      ' ', h('a', { href: '#profile' }, 'Review or edit it')));
  }
}

// ---- guided tour (after "Try the sample profile") ------------------------------------

// The two bars above the tabs. Drawing them never changes any saved setting.
function drawChrome() {
  drawTour();
  drawChecklist();
}

function drawTour() {
  const box = document.getElementById('tour');
  box.replaceChildren();
  const bar = S.profile ? tourBar(S.tour, { onNext: () => goTour(nextStep(S.tour)), onBack: () => goTour(prevStep(S.tour)), onClose: closeTour }) : null;
  if (bar) box.append(bar);
}

function drawChecklist() {
  const box = document.getElementById('checklist');
  box.replaceChildren();
  const bar = checklistBar(checklist({ profile: S.profile, settings: S.settings, snapshots: S.snapshots }), {
    onClose: async () => { S.settings.checklistDismissed = true; await save('settings'); drawChecklist(); },
  });
  if (bar) box.append(bar);
}

// Closing (or finishing) the tour: remember it was seen so it does not start again by itself.
async function closeTour() {
  S.tour = null;
  if (!S.settings.tourSeen) { S.settings.tourSeen = true; await save('settings'); }
  drawTour();
}

// Move the tour to a step, going to that step's tab.
function goTour(step) {
  if (step === null) return closeTour();
  S.tour = step;
  const tab = tourView(step).tab;
  if (location.hash.slice(1) === tab) showTab(tab); else location.hash = tab;
}

// The user has looked over their profile: tick that checklist item.
async function markReviewed() {
  if (S.settings.profileReviewed) return;
  S.settings.profileReviewed = true;
  await save('settings');
}

// Sample job ad, used by the Tailor tab and the tour.
async function trySampleAd() {
  S.ad = await (await fetch('data/sample-job-ad.txt')).text();
  drawTailor();
  runMatch();
}

function startTour(replay) {
  if (shouldStartTour({ settings: S.settings, replay })) goTour(0);
}

function section(name) {
  const el = document.getElementById(`tab-${name}`);
  el.replaceChildren();
  return el;
}

async function dismissWelcome() {
  S.welcomeOpen = false;
  if (!S.settings.welcomeSeen) { S.settings.welcomeSeen = true; await save('settings'); }
}

function welcomeEl() {
  return welcomeScreen({
    onSample: async () => { await dismissWelcome(); await loadSample(); },
    onImport: async () => { await dismissWelcome(); if (location.hash === '#profile') showTab('profile'); else location.hash = 'profile'; },
    onSkip: async () => { await dismissWelcome(); showTab(location.hash.slice(1) || 'sync'); },
  });
}

function drawNoProfile(name) {
  if (shouldShowWelcome({ profile: S.profile, settings: S.settings })) return section(name).append(welcomeEl());
  section(name).append(h('div', { class: 'panel' },
    h('h2', {}, 'Start with your master profile'),
    h('p', { class: 'lead' }, 'Import your resume (PDF, Word or text), a LinkedIn data export or a JSON Resume file, or try the app with a sample profile first. Everything stays on this computer.'),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => (location.hash = 'profile') }, 'Import my profile'),
      h('button', { onclick: loadSample }, 'Use the sample profile'))));
}

// ---- sync -------------------------------------------------------------------------

function siteStatus(id) {
  const r = render(S.profile, id, { dates: datesFor(S.settings, id) });
  const d = diff(r, S.snapshots[id]);
  return { r, d };
}

// A gap was fixed in place: save the master profile and redraw so the gap disappears.
function appliedFix() {
  save('profile');
  toast('Saved to your master profile.');
  drawSync();
}

function drawSync() {
  const el = section('sync');
  const anyAccess = SITE_IDS.some((id) => S.access[id]);
  const next = !access.available() ? 'Next step: pick a site below, press "Show fields", fill it, then press Save on the site yourself.'
    : !anyAccess ? 'Next step: press "Allow Fill button on all sites" below (one browser prompt), or turn on a single site in its row.'
    : SITE_IDS.some((id) => modeOf(id) === 'auto') ? 'Next step: press "Start automatic run" above.'
    : 'Next step: open a site in a tab and press the ⇄ button in a field, or choose "Automatic" in the Mode column to let Resumecho run it.';
  el.append(
    h('h2', {}, 'Sync your profiles'),
    h('p', { class: 'lead' }, 'Sign in to each site in this browser, then let Resumecho fill it. Mark a site as synced when you are done, and next time only the changes show up.'),
    h('p', { class: 'next-step' }, h('strong', {}, next)),
    drawAuto());
  if (!Object.keys(S.snapshots).length) el.append(emptyState('Nothing synced yet',
    'This tab is where you send your profile to your job sites. Start with one: press "Show fields" on a site below to see exactly what would go in, then fill it on the site and press Save there yourself.',
    [[`Show fields for ${SITES[S.selectedSite].name}`, () => document.getElementById('site-fields')?.scrollIntoView({ block: 'start' }), true]]));
  el.append(h('details', { class: 'panel' }, h('summary', {}, 'More: dates, missing data, fill order'),
    h('div', { class: 'row small' }, h('strong', {}, 'Dates'),
      h('label', { class: 'row small' }, 'Detail to fill (every site) ', dateSelect(S.settings, null, async () => { await save('settings'); drawSync(); })),
      h('span', { class: 'muted' }, 'It only ever shortens a date. A site with only month and year never gets a day. Change one site in the table below.')),
    reportPanel(S.profile, S.settings, appliedFix),
    drawRun()));

  const rows = SITE_IDS.map((id) => {
    const s = SITES[id];
    const { r, d } = siteStatus(id);
    const status = d.status === 'never-synced' ? chip('never synced', 'info')
      : d.status === 'up-to-date' ? chip('up to date', 'ok') : chip(`${d.changes.length} change${d.changes.length > 1 ? 's' : ''}`, 'warn');
    const mode = h('select', { 'aria-label': `${s.name} mode`, onchange: async (e) => {
      const v = e.target.value;
      if (v === 'auto') { S.noticeSite = id; return drawSync(); } // the risk notice comes first; nothing changes until it is accepted
      S.settings = stopAuto(S.settings, id);
      S.settings.modes[id] = v;
      S.noticeSite = null;
      await save('settings');
      drawSync();
    } },
      h('option', { value: 'fill', selected: modeOf(id) === 'fill' }, 'Fill on click'),
      h('option', { value: 'copy', selected: modeOf(id) === 'copy' }, 'Copy only'),
      h('option', { value: 'auto', selected: modeOf(id) === 'auto' }, 'Automatic (after a risk notice)'));
    // Inline Fill button: needs this one site allowed in the browser. Asking must be the first
    // thing the click does (the browser only allows it from a click).
    const inline = access.available()
      ? h('label', { class: 'row small', title: 'Shows a small ⇄ button inside the fields Resumecho recognises on this site. The browser asks you to allow the site once; turn it off to remove the access.' },
          h('input', { type: 'checkbox', checked: !!S.access[id], 'aria-label': `Fill button on ${s.name}`, onchange: async (e) => {
            const on = e.target.checked;
            try {
              if (on) {
                const ok = await access.requestAccess(id);
                if (ok) toast(`Fill button on for ${s.name}. Reload any ${s.name} tab that is already open.`);
                else toast(`${s.name} was not allowed, so the Fill button stays off.`);
              } else {
                await access.removeAccess(id);
                toast(`Fill button off for ${s.name}. Resumecho no longer has access to it.`);
              }
            } catch (err) { toast(`Could not change access: ${err.message}`); }
            await loadAccess();
            drawSync();
          } }), 'on the page')
      : h('span', { class: 'small muted' }, 'in the extension');
    const signed = h('input', { type: 'checkbox', checked: !!S.settings.signedIn[id], 'aria-label': `Signed in to ${s.name}`, onchange: async (e) => { S.settings.signedIn[id] = e.target.checked; await save('settings'); drawSync(); } });
    return h('tr', { class: S.selectedSite === id ? 'selected' : '' },
      h('td', {}, h('strong', {}, s.name), r.warnings.length ? h('div', {}, h('span', { title: `${r.warnings.length > 1 ? 'These are' : 'This is'} things ${s.name} may reject or cut, such as a text over its length limit or a date it only partly accepts. Press "Show fields" to see each one and which entry it belongs to.` }, chip(`${r.warnings.length} warning${r.warnings.length > 1 ? 's' : ''}`, 'bad')), ' ', h('button', { class: 'small', onclick: () => { S.selectedSite = id; drawSync(); document.getElementById('site-fields')?.scrollIntoView({ block: 'start' }); } }, 'What are these?')) : null),
      h('td', {}, h('label', { class: 'row' }, signed, 'signed in')),
      h('td', {}, h('a', { href: editUrl(id), target: '_blank', rel: 'noopener' }, 'Open edit page ↗')),
      h('td', {}, status, S.snapshots[id] ? h('div', { class: 'small muted' }, `last ${localDate(S.snapshots[id].takenAt)}`) : null),
      h('td', {}, mode),
      h('td', {}, dateSelect(S.settings, id, async () => { await save('settings'); drawSync(); })),
      h('td', {}, inline),
      h('td', {}, h('button', { onclick: () => { S.selectedSite = id; drawSync(); } }, 'Show fields')));
  });
  if (S.noticeSite) el.append(drawNotice(S.noticeSite));
  if (access.available()) el.append(h('div', { class: 'row' },
    h('button', { onclick: async () => {
      try {
        const ok = await access.requestAll();
        toast(ok ? 'Fill button allowed on all sites. Reload any open site tab.' : 'Not allowed, so nothing changed.');
      } catch (err) { toast(`Could not change access: ${err.message}`); }
      await loadAccess();
      drawSync();
    } }, 'Allow Fill button on all sites'),
    h('span', { class: 'small muted' }, 'One browser prompt for every site below. You can turn a site off again in its row.')));
  el.append(h('div', { class: 'panel table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Site', 'Sign in', 'Edit page', 'Status', 'Mode', 'Dates', 'Fill button', ''].map((t) => h('th', {}, t)))),
    h('tbody', {}, rows))));
  el.append(drawSiteDetail(S.selectedSite));
}

// The prominent start of automatic mode: what it is, which sites have it on, and one big Start button.
function drawAuto() {
  const onSites = SITE_IDS.filter((id) => modeOf(id) === 'auto');
  const { steps } = planRun(S.profile, S.snapshots, S.settings);
  const autoSteps = steps.filter((x) => x.mode === 'auto');
  const panel = h('div', { class: 'panel note ok', id: 'auto-start' });
  panel.append(h('h3', { style: 'margin:0 0 6px' }, 'Automatic mode: let Resumecho fill and save for you'),
    h('ol', { class: 'small' },
      h('li', {}, 'Turn it on for a site below. You read that site\'s risk notice first.'),
      h('li', {}, 'Press "Start automatic run". Resumecho opens the site\'s edit page.'),
      h('li', {}, 'Open the form you want updated (for example Add certification). A bar appears on the page: press "Run automatically" in it.'),
      h('li', {}, 'It fills, presses Save only, checks the result, and moves to the next form at a human pace. Stop is always on the bar. It never presses Apply, Send, Connect or Post.')),
    h('div', { class: 'row' }, ...SITE_IDS.map((id) => {
      const on = modeOf(id) === 'auto';
      if (id === 'onlinejobs' && !on) return h('span', { class: 'small muted' }, `${SITES[id].name}: copy only`);
      return on
        ? h('span', { class: 'row small' }, chip(`${SITES[id].name}: on`, 'ok'), h('button', { onclick: async () => { S.settings = stopAuto(S.settings, id); await save('settings'); drawSync(); } }, 'Turn off'))
        : h('button', { onclick: () => { S.noticeSite = id; drawSync(); document.getElementById('auto-notice')?.scrollIntoView({ block: 'center' }); } }, `Turn on for ${SITES[id].name}`);
    })),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { class: 'primary', disabled: !autoSteps.length, onclick: async () => { await runMsg('start'); await runMsg('open'); } }, 'Start automatic run'),
      h('span', { class: 'small muted' }, !onSites.length ? 'Turn it on for a site first.'
        : autoSteps.length ? `${autoSteps.length} form${autoSteps.length > 1 ? 's' : ''} ready to run automatically.`
          : 'Nothing to update, or tick "signed in" for that site in the table below.')));
  return panel;
}

// Risk notice for automatic mode (BRIEF §3). Accepting needs the tick; it is kept per site and
// asked again when that site's terms line changes. Declining or closing changes nothing.
function drawNotice(id) {
  const n = noticeFor(id);
  const tick = h('input', { type: 'checkbox', 'aria-label': `I understand the risk of automatic mode on ${n.site}` });
  const accept = h('button', { class: 'primary', disabled: true, onclick: async () => {
    S.settings = acceptNotice(S.settings, id);
    S.noticeSite = null;
    await save('settings');
    toast(`Automatic mode is on for ${n.site}. Next: press "Start automatic run" at the top of this tab.`);
    drawSync();
  } }, 'Turn on automatic mode');
  tick.addEventListener('change', () => { accept.disabled = !tick.checked; });
  return h('div', { class: 'panel note bad', id: 'auto-notice', role: 'alertdialog', 'aria-label': `Automatic mode risk notice for ${n.site}` },
    h('strong', {}, `Automatic mode on ${n.site}`),
    h('p', {}, n.warning),
    h('p', { class: 'small' }, `What ${n.site} says: ${n.terms}`),
    h('p', { class: 'small' }, 'You start every run. It fills a form, presses Save only, reads the result back, and moves on at a human pace. Stop is always visible. It never presses Apply, Send, Connect or Post, and a step that cannot be confirmed goes back to Fill on click.'),
    h('label', { class: 'row' }, tick, `I understand and accept the risk for ${n.site}`),
    h('div', { class: 'row' }, accept, h('button', { onclick: () => { S.noticeSite = null; drawSync(); } }, 'Not now')));
}

// Name of the job/certification/degree an entry key belongs to: the group of its first field.
function entryLabel(r, entry) {
  const f = r.fields.find((x) => x.key.startsWith(`${entry}:`));
  return (f?.group || entry).split('|').join(' · ');
}

function drawSiteDetail(id) {
  const s = SITES[id];
  const { r, d } = siteStatus(id);
  const changed = new Map(d.changes.map((c) => [c.key, c]));
  const panel = h('div', { class: 'panel', id: 'site-fields' });
  panel.append(h('div', { class: 'row' },
    h('h3', { style: 'margin:0' }, `${s.name} fields`),
    h('span', { class: 'spacer' }),
    h('label', { class: 'row small' }, h('input', { type: 'checkbox', checked: S.onlyChanged, onchange: (e) => { S.onlyChanged = e.target.checked; drawSync(); } }), 'only changed'),
    h('button', { class: 'primary', onclick: () => markSynced(id) }, 'Mark as synced')));
  panel.append(h('p', { class: 'small muted' }, s.terms));
  const help = siteHelp(s.name, { available: access.available() });
  if (help) panel.append(h('details', { class: 'note' }, h('summary', {}, help.title), help.lines.map((l) => h('p', { class: 'small tight' }, l))));
  if (r.warnings.length) panel.append(h('p', { class: 'small muted' }, `Warnings are things ${s.name} may reject or shorten. Each line names the entry it belongs to.`));
  for (const w of r.warnings) {
    const label = w.entry ? entryLabel(r, w.entry) : '';
    panel.append(h('div', { class: 'note bad' }, label ? h('strong', {}, `${label}: `) : null, w.reason));
  }
  panel.append(...gapNotes(S.profile, r.missing, appliedFix));
  for (const m of r.reminders) panel.append(h('div', { class: 'note' }, m));
  if (d.status === 'up-to-date') panel.append(h('div', { class: 'note' }, 'Nothing changed since the last sync.'));
  for (const c of d.changes.filter((c) => c.kind === 'removed')) {
    panel.append(h('div', { class: 'note warn' }, `Removed from your profile since the last sync: ${c.key}. Delete it on ${s.name} by hand if it is still there.`));
  }

  let group = null, box = null;
  for (const f of r.fields) {
    const c = changed.get(f.key);
    if (S.onlyChanged && !c) continue;
    if (f.group !== group) {
      group = f.group;
      box = h('div', { class: 'group' }, h('h4', {}, group));
      panel.append(box);
    }
    const head = h('div', { class: 'field-head' },
      h('strong', {}, f.label),
      f.limit ? h('span', {}, `${f.value.length}/${f.limit}`) : null,
      f.over ? chip(`${f.over} over`, 'bad') : null,
      c && d.status !== 'never-synced' ? chip(c.kind, 'warn') : null,
      h('span', { class: 'spacer' }),
      h('button', { onclick: () => copy(f.value, f.label) }, 'Copy'));
    const body = [head, h('pre', {}, f.value)];
    if (c?.kind === 'changed') {
      body.push(h('div', { class: 'diff' }, h('span', { class: 'small muted' }, 'Since last sync: '), wordDiff(c.before, c.after).map((w) =>
        w.op === ' ' ? w.text : h('span', { class: w.op === '+' ? 'add' : 'del' }, w.text))));
    }
    box.append(h('div', { class: `field${c && d.status === 'changed' ? ' changed' : ''}` }, body));
  }
  return panel;
}

// ---- guided run (lib/run.js; the state lives in the background worker) ----

async function runMsg(action) {
  if (!store.inExtension) { toast('The guided run works inside the extension only.'); return null; }
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type: 'resumecho:run', action });
  } catch {
    // The extension was reloaded or updated while this tab stayed open: it can no longer reach it.
    toast('Resumecho was updated. Reload this tab (F5), then try again.');
    return null;
  }
  if (res?.note) toast(res.note);
  return res;
}

function drawRun() {
  const panel = h('div', { class: 'panel' });
  const run = S.run;
  const step = currentStep(run);
  if (!run) {
    const { steps, skippedSites } = planRun(S.profile, S.snapshots, S.settings);
    const sites = new Set(steps.map((x) => x.site)).size;
    panel.append(h('div', { class: 'row' },
      h('h3', { style: 'margin:0' }, 'Guided run'), h('span', { class: 'spacer' }),
      h('button', { class: 'primary', disabled: !steps.length, onclick: async () => { await runMsg('start'); await runMsg('open'); } }, 'Start guided run')),
      h('p', { class: 'small' }, steps.length
        ? `${steps.length} edit form${steps.length > 1 ? 's' : ''} to update on ${sites} site${sites > 1 ? 's' : ''}. The run opens each site's edit page and tells you which form to open; on Fill-on-click sites you fill it (Fill whole form fills just that entry), check it and press Save yourself, then press Saved; on automatic sites press "Run automatically" in the page bar instead. Only then is that form marked as synced.`
        : 'Nothing to update on the sites you are signed in to.'),
      skippedSites.length ? h('p', { class: 'small muted' }, `Not included until you tick "signed in": ${skippedSites.map((id) => SITES[id].name).join(', ')}.`) : null);
    return panel;
  }
  const saved = run.results.filter((x) => x === 'saved').length;
  const skipped = run.results.filter((x) => x === 'skip').length;
  panel.append(h('div', { class: 'row' },
    h('h3', { style: 'margin:0' }, run.finished ? 'Guided run done' : `Guided run · step ${run.index + 1} of ${run.steps.length}`),
    h('span', { class: 'spacer' }),
    h('button', { onclick: () => runMsg('stop') }, run.finished ? 'Close' : 'Stop run')));
  if (step) {
    panel.append(h('div', { class: 'note' },
      h('strong', {}, `${step.siteName} · ${step.group}`), h('br'),
      step.removed ? `Removed from your profile: delete these on ${step.siteName} by hand: ${step.labels.join(', ')}.`
        : `Open the edit form for "${step.group}" and update: ${step.labels.join(', ')}. `
          + (step.mode === 'fill' && step.fillable ? 'Use Fill whole form in the bar on the page, the ⇄ button or the toolbar button.' : 'Copy each field from the toolbar button.')
          + ' Check it and press Save on the site yourself.'),
      h('div', { class: 'row', style: 'margin-top:6px' },
        h('button', { onclick: () => runMsg('open') }, `Open ${step.siteName} edit page ↗`),
        h('button', { class: 'primary', onclick: () => runMsg('saved') }, 'Saved on the site'),
        h('button', { onclick: () => runMsg('skip') }, 'Skip')));
  } else {
    panel.append(h('p', {}, `${saved} form${saved === 1 ? '' : 's'} saved and marked as synced, ${skipped} skipped.`));
  }
  panel.append(h('ol', { class: 'small' }, run.steps.map((x, i) => h('li', { class: i === run.index && !run.finished ? 'selected' : '' },
    `${x.siteName} · ${x.group}`, run.results[i] ? chip(run.results[i] === 'saved' ? 'saved' : 'skipped', run.results[i] === 'saved' ? 'ok' : 'warn') : null))));
  return panel;
}

async function markSynced(id) {
  S.snapshots[id] = snapshot(render(S.profile, id, { dates: datesFor(S.settings, id) }));
  await save('snapshots');
  toast(`${SITES[id].name} marked as synced.`);
  drawSync();
}

// ---- tailor ----------------------------------------------------------------------

function drawTailor() {
  const el = section('tailor');
  el.append(h('h2', {}, 'Tailor your resume to a job'),
    h('p', { class: 'lead' }, 'Paste a job ad, or a link to one. The app finds the skills it asks for, checks your profile for evidence, and suggests what to move, show or hide. It never adds a skill you have not claimed: where something is missing, you decide whether to write it in.'));
  const ta = h('textarea', { rows: 10, placeholder: 'Paste the job ad here…', 'aria-label': 'Job ad' }, S.ad);
  el.append(h('div', { class: 'panel' }, ta, h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'primary', onclick: () => { S.ad = ta.value; runMatch(); } }, 'Check match'),
    h('button', { onclick: trySampleAd }, 'Try a sample ad'))));
  if (S.adLink) el.append(fetchAdPanel(S.adLink));
  else if (S.match) el.append(drawMatch());
  else el.append(emptyState('No job ad yet',
    'This tab compares your profile with one job ad and suggests what to show first. Paste an ad above and press "Check match", or try the example.',
    [['Try a sample ad', trySampleAd, true]]));
}

// A bare link is not an ad. Ask first; fetch only on the button, one page, from this browser.
function fetchAdPanel(url) {
  const status = h('p', { class: 'small muted' });
  const go = async () => {
    status.textContent = 'Fetching…';
    try {
      const origin = `${url.origin}/*`;
      const cp = globalThis.chrome && chrome.permissions;
      if (cp && !(await cp.contains({ origins: [origin] })) && !(await cp.request({ origins: [origin] }))) {
        status.textContent = `Not allowed. Open the page yourself, copy the ad text and paste it above.`;
        return;
      }
      const res = await fetch(url.href, { credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = adTextFromHtml(await res.text());
      if (text.length < 200) throw new Error('page has no readable ad text (it may need a sign-in or build itself in the browser)');
      S.ad = text;
      runMatch();
    } catch (e) {
      status.textContent = `Could not read that page (${e.message}). Open it, copy the ad text and paste it above instead.`;
    }
  };
  return h('div', { class: 'panel' },
    h('p', {}, h('strong', {}, 'That is a link, not an ad. '), `Fetch the ad from ${url.hostname}?`),
    h('p', { class: 'small muted' }, 'Resumecho loads that one page from your own browser, only when you press the button. The browser asks you to allow that site first. Nothing is sent anywhere else. If the page needs a sign-in, paste the text instead.'),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: go }, 'Fetch the ad')), status);
}

function runMatch() {
  if (!S.ad.trim()) return toast('Paste a job ad first.');
  const link = bareUrl(S.ad);
  if (link) { S.match = null; S.adLink = link; return drawTailor(); }
  S.adLink = null;
  S.match = matchAd(S.profile, S.ad);
  S.tailorAI = null;
  S.cpTailor = false;
  drawTailor();
}

const STATUS = {
  evidence: ['in a bullet', 'ok'], listed: ['skills list only', 'warn'], related: ['missing, related found', 'warn'], missing: ['missing', 'bad'],
};

function drawMatch() {
  const m = S.match;
  const wrap = h('div');
  wrap.append(h('div', { class: 'panel' },
    h('div', { class: 'row' }, h('div', {}, h('div', { class: 'score' }, `${m.score}%`), h('div', { class: 'small muted' }, 'weighted match')),
      h('div', { style: 'margin-left:16px' }, h('strong', {}, m.title), h('div', { class: 'meter' }, h('span', { style: `width:${m.score}%` })),
        h('div', { class: 'small muted' }, `${m.terms.length} known skills found in the ad. Required counts 3×, duties 2×, nice-to-have 1×.`)))));

  wrap.append(h('div', { class: 'panel table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['Skill', 'Weight', 'Status', 'Where / what to do'].map((t) => h('th', {}, t)))),
    h('tbody', {}, m.terms.map((t) => h('tr', {},
      h('td', {}, t.label), h('td', {}, t.weight), h('td', {}, chip(...STATUS[t.status])),
      h('td', { class: 'small' }, t.where.length ? t.where[0] : '', t.suggestion ? h('div', { class: 'muted' }, t.suggestion) : null))))),
    m.unknown.length ? h('p', { class: 'small' }, h('strong', {}, 'Terms the app does not know yet: '), m.unknown.map((u) => u.term).join(', '), '. Judge these yourself.') : null));

  const sug = suggestTailoring(S.profile, m);
  wrap.append(h('div', { class: 'panel' }, h('h3', { style: 'margin-top:0' }, 'Suggestions'), h('ul', {}, sug.notes.map((n) => h('li', {}, n)))));

  // Optional: rewrite wording with a chatbot (copy prompt). Accepted lines go into this
  // tailored version only; the master profile is not changed.
  if (S.cpTailor) {
    wrap.append(copyPromptPanel({
      title: 'Tailor the wording with a chatbot (optional)',
      intro: 'For your summary and the roles that match this ad best. Accepted lines go into this tailored version only; your master profile stays as it is.',
      build: (includeContact) => buildPrompt('tailor', { profile: S.profile, adText: S.ad, match: m }, { includeContact }),
      profile: S.profile, targets: m.terms, applyLabel: 'Use in this tailored version',
      onApply: (changes) => {
        const ai = { summary: null, rewrites: {} };
        for (const c of changes) {
          if (c.slot.kind === 'summary') ai.summary = c.text;
          else ai.rewrites[`${c.slot.key}#${c.slot.i}`] = c.text;
        }
        S.tailorAI = ai;
        S.cpTailor = false;
        toast(`${changes.length} line${changes.length > 1 ? 's' : ''} added to the tailored version.`);
        drawTailor();
      },
    }));
  } else {
    wrap.append(h('div', { class: 'panel row' },
      h('span', {}, S.tailorAI ? `${Object.keys(S.tailorAI.rewrites).length + (S.tailorAI.summary ? 1 : 0)} reworded line(s) from a chatbot are in the tailored version below.` : 'Want the wording itself tailored? A free chatbot can do it; the app checks what comes back.'),
      h('span', { class: 'spacer' }),
      S.tailorAI ? h('button', { onclick: () => { S.tailorAI = null; drawTailor(); } }, 'Remove them') : null,
      h('button', { onclick: () => { S.cpTailor = true; drawTailor(); } }, 'Tailor with a chatbot')));
  }

  const version = {
    jobTitle: m.title, adText: S.ad, createdAt: new Date().toISOString(),
    order: S.tailorOpts.order ? sug.order : {},
    hiddenWork: S.tailorOpts.hideQuiet ? sug.quietRoles : [],
    skillsFirst: sug.skillsFirst,
    ...(S.tailorAI?.summary ? { summary: S.tailorAI.summary } : {}),
    ...(S.tailorAI ? { rewrites: S.tailorAI.rewrites } : {}),
  };
  const tailored = applyTailoring(S.profile, version);
  const opt = (key, label) => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: S.tailorOpts[key], onchange: (e) => { S.tailorOpts[key] = e.target.checked; drawTailor(); } }), label);
  wrap.append(h('div', { class: 'panel' },
    h('h3', { style: 'margin-top:0' }, 'Tailored version'),
    h('div', { class: 'row' }, opt('order', 'Put the best-matching bullet first in each role'), opt('hideQuiet', `Hide roles that match nothing (${sug.quietRoles.length})`)),
    h('div', { class: 'row', style: 'margin:8px 0' },
      h('button', { class: 'primary', onclick: () => printResume(tailored) }, 'Print / Save as PDF'),
      h('button', { onclick: async () => { S.versions.unshift(version); await save('versions'); toast('Tailored version saved.'); drawTailor(); } }, 'Save this version')),
    h('div', { class: 'preview' }, resumeElement(tailored, h))));

  if (S.versions.length) {
    wrap.append(h('div', { class: 'panel' }, h('h3', { style: 'margin-top:0' }, 'Saved versions'),
      h('ul', {}, S.versions.map((v, i) => h('li', {}, `${v.jobTitle} · ${localDate(v.createdAt)} `,
        h('button', { onclick: () => printResume(applyTailoring(S.profile, v)) }, 'Print'), ' ',
        h('button', { onclick: async () => { S.versions.splice(i, 1); await save('versions'); drawTailor(); } }, 'Delete'))))));
  }
  return wrap;
}

function printResume(p) {
  document.getElementById('print-area').replaceChildren(resumeElement(p, h));
  window.print();
}

// ---- advice (linter) ---------------------------------------------------------

// Redraw only the advice panel, so unsaved edits in the form below are kept.
function redrawAdvice() { document.getElementById('advice')?.replaceWith(adviceSection()); }

function adviceSection() {
  const el = h('details', { class: 'panel', id: 'advice', open: S.adviceOpen !== false, ontoggle: (e) => { S.adviceOpen = e.target.open; } });
  const findings = lint(S.profile, { muted: S.settings.muted });
  el.append(h('summary', {}, h('strong', {}, `Resume advice (${findings.length})`)),
    h('p', { class: 'lead' }, `${findings.length} thing${findings.length === 1 ? '' : 's'} to look at. Each one says why it matters and what to do. Rules are advice, not law: mute any that do not fit you.`));
  const order = { error: 0, warn: 1, info: 2 };
  const box = h('div');
  for (const f of findings.sort((a, b) => order[a.severity] - order[b.severity])) {
    box.append(h('div', { class: `finding ${f.severity}` },
      h('div', { class: 'row' }, chip(f.severity, f.severity === 'error' ? 'bad' : f.severity === 'warn' ? 'warn' : 'info'), h('strong', {}, f.title), h('span', { class: 'small muted' }, f.where + (f.detail ? ` · ${f.detail}` : '')),
        h('span', { class: 'spacer' }), h('button', { class: 'small', onclick: () => mute(f.rule) }, 'Mute rule')),
      h('q', {}, f.text),
      h('div', { class: 'small' }, h('strong', {}, 'Why: '), f.why),
      h('div', { class: 'small' }, h('strong', {}, 'Do instead: '), f.fix)));
  }
  if (!findings.length) box.append(h('p', {}, 'Nothing to flag.'));
  el.append(box);
  el.append(drawRewriteRole(findings));
  if (S.settings.muted.length) {
    el.append(h('div', { class: 'small' }, 'Muted: ', S.settings.muted.map((id) => h('button', { onclick: () => unmute(id), style: 'margin:2px' }, `${RULES.find((r) => r.id === id)?.title || id} ✕`))));
  }
  return el;
}

// Optional chatbot rewrite of one role's bullets (copy prompt). Accepted lines change the master profile.
function drawRewriteRole(findings) {
  const work = S.profile.work || [];
  const prefix = (w) => `${w.position} | ${w.name}`;
  const countFor = (w) => findings.filter((f) => f.where === prefix(w) || f.where.startsWith(`${prefix(w)}, bullet`)).length;
  const select = h('select', { 'aria-label': 'Role to rewrite', onchange: (e) => { S.cpRole = e.target.value === '' ? null : Number(e.target.value); redrawAdvice(); } },
    h('option', { value: '' }, 'Pick a role…'),
    work.map((w, i) => h('option', { value: String(i), selected: S.cpRole === i }, `${w.position} | ${w.name}${countFor(w) ? ` (${countFor(w)} to look at)` : ''}`)));
  const wrap = h('div', {}, h('div', { class: 'panel row' },
    h('span', {}, 'Rewrite a role\'s bullets with a free chatbot (optional):'), select));
  if (S.cpRole === null || !work[S.cpRole]) return wrap;
  const w = work[S.cpRole];
  const mine = findings.filter((f) => f.where === prefix(w) || f.where.startsWith(`${prefix(w)}, bullet`));
  wrap.append(copyPromptPanel({
    title: `Rewrite: ${prefix(w)}`,
    intro: 'The prompt includes this role\'s bullets and the problems listed above for it. Lines you use replace the bullets in your master profile (export it first if you want a copy of the old one).',
    build: (includeContact) => buildPrompt('rewrite-role', { profile: S.profile, workIndex: S.cpRole, findings: mine }, { includeContact }),
    profile: S.profile, applyLabel: 'Save to my profile',
    onApply: async (changes) => {
      const next = structuredClone(S.profile);
      const role = next.work.find((x) => workKey(x) === workKey(w));
      for (const c of changes) if (role && c.slot.kind === 'bullet') role.highlights[c.slot.i] = c.text;
      if (await setProfile(next)) { S.cpRole = null; drawProfile(); }
    },
  }));
  return wrap;
}

async function mute(id) { S.settings.muted = [...new Set([...S.settings.muted, id])]; await save('settings'); redrawAdvice(); }
async function unmute(id) { S.settings.muted = S.settings.muted.filter((x) => x !== id); await save('settings'); redrawAdvice(); }

// ---- profile ------------------------------------------------------------------

function drawProfile() {
  const el = section('profile');
  if (S.review) {
    el.append(reviewScreen({
      ...S.review, current: S.profile,
      onSave: async (p, status) => { if (await setProfile(p, status)) { await markReviewed(); S.review = null; location.hash = 'sync'; } },
      onCancel: () => { S.review = null; drawProfile(); },
    }));
    return;
  }
  el.append(h('h2', {}, 'Master profile'),
    h('p', { class: 'lead' }, 'Your one source of truth: every site\'s text, every tailored resume and every fill comes from it. It lives in this browser only. Export it to keep a copy.'));
  const file = h('input', { type: 'file', accept: ACCEPT, 'aria-label': 'Resume file', onchange: (e) => importAny(e.target.files[0]) });
  const paste = h('textarea', { rows: 5, placeholder: 'Or paste your resume text here…', 'aria-label': 'Resume text' });
  el.append(h('div', { class: 'panel' },
    h('h3', { style: 'margin-top:0' }, S.profile ? 'Import again' : 'Bring in your resume'),
    h('p', { class: 'small muted' }, 'PDF, Word (.docx), text or a LinkedIn data export (.zip): read on this computer, and you check the result before anything is saved. A JSON Resume file (.json) is saved straight away.'),
    h('label', { class: 'row' }, file),
    h('div', { style: 'margin-top:8px' }, paste),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { onclick: () => { if (paste.value.trim()) { S.review = { imported: importText(paste.value), fileName: 'pasted text' }; drawProfile(); } } }, 'Read pasted text'),
      h('button', { onclick: loadSample }, 'Use the sample profile'),
      S.profile ? h('button', { onclick: exportProfile }, 'Export JSON') : null)));
  if (!S.profile) return;
  const p = S.profile;
  el.append(h('div', { class: 'panel' },
    h('strong', {}, p.basics.name), ' · ', p.basics.label || '',
    h('div', { class: 'small muted' }, `${p.work?.length || 0} roles · ${(p.skills || []).reduce((n, s) => n + (s.keywords?.length || 1), 0)} skills · ${p.certificates?.length || 0} certifications · ${p.projects?.length || 0} projects`),
    S.settings.profileReviewed ? null : h('div', { class: 'row gap-top' },
      h('span', { class: 'small muted' }, 'Read it over below. When it looks right:'),
      h('button', { onclick: async () => { await markReviewed(); drawProfile(); drawChrome(); } }, 'Looks good, I checked it'))));
  el.append(adviceSection(), profileEditor());
}

// Buttons beside each role. Advice opens the advice panel on that role; Tailor goes to the
// job-ad matcher (it works on the whole resume, so the role only picks the way in).
function roleAction(kind, role) {
  if (kind === 'tailor') return showTab('tailor');
  const i = (S.profile.work || []).findIndex((x) => workKey(x) === workKey(role));
  if (i < 0) return; // a role not saved yet has no advice
  S.cpRole = i;
  S.adviceOpen = true;
  redrawAdvice();
  document.getElementById('advice')?.scrollIntoView({ block: 'start' });
}

// Edit the saved profile as a form or as one big text box (JSON). Edits carry over when
// switching; nothing is saved until "Save changes".
function profileEditor() {
  const mode = S.settings.editorMode === 'text' ? 'text' : 'form';
  const draft = S.editDraft || S.profile;
  const errs = h('div');
  const body = h('div');
  let current;
  if (mode === 'form') {
    const f = profileForm({ profile: draft, base: S.profile, onRoleAction: roleAction });
    body.append(h('p', { class: 'small muted' }, 'Per-site settings and any fields this form does not show are kept as they are. Switch to Text box to see or change them.'), f.el);
    current = () => f.read();
  } else {
    const ta = h('textarea', { rows: 28, spellcheck: 'false', 'aria-label': 'Profile as JSON text' }, JSON.stringify(draft, null, 2));
    body.append(h('p', { class: 'small muted' }, 'The whole profile as JSON Resume text, including per-site settings ("x-resumecho") and per-role overrides ("x-sites").'), ta);
    current = () => { try { return JSON.parse(ta.value); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); } };
  }
  const take = () => { try { return current(); } catch (e) { errs.replaceChildren(h('div', { class: 'note bad' }, e.message)); return null; } };
  const switchTo = async (m) => {
    if (m === mode) return;
    const next = take();
    if (!next) return;
    S.editDraft = next;
    S.settings.editorMode = m;
    await save('settings');
    drawProfile();
    document.getElementById('editor')?.scrollIntoView({ block: 'start' });
  };
  const segBtn = (m, label) => h('button', { type: 'button', 'aria-pressed': String(mode === m), onclick: () => switchTo(m) }, label);
  const unsaved = S.editDraft && JSON.stringify(S.editDraft) !== JSON.stringify(S.profile);
  return h('div', { class: 'panel', id: 'editor' },
    h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, 'Edit'), unsaved ? chip('unsaved changes', 'warn') : null,
      h('span', { class: 'spacer' }),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Edit as' }, segBtn('form', 'Form'), segBtn('text', 'Text box'))),
    body, errs,
    h('div', { class: 'row rv-actions' },
      h('button', { class: 'primary', type: 'button', onclick: async () => {
        const next = take();
        if (next && await setProfile(next, errs)) { await markReviewed(); drawProfile(); drawChrome(); }
      } }, 'Save changes'),
      h('button', { type: 'button', onclick: () => { S.editDraft = null; drawProfile(); } }, 'Undo unsaved changes')));
}

async function setProfile(p, errBox) {
  const errs = validate(p);
  if (errs.length) {
    const box = errBox || document.getElementById('tab-profile');
    box.append(h('div', { class: 'note bad' }, h('strong', {}, 'Profile problems: '), errs.join(' ')));
    return false;
  }
  S.profile = p;
  S.editDraft = null;
  await save('profile');
  S.match = null;
  toast('Profile saved.');
  return true;
}

async function importAny(f) {
  if (!f) return;
  toast(`Reading ${f.name}…`);
  try {
    const imported = await importFile(f.name, await f.arrayBuffer());
    // A JSON Resume file is already structured: load it as is (keeps every extra field).
    if (imported.kind === 'JSON Resume') {
      if (await setProfile(imported.result.profile)) {
        S.flash = `Saved your profile from ${f.name}: ${imported.result.profile.work?.length || 0} roles. A JSON Resume file is already in the right shape, so there is no review step.`;
        if (location.hash === '#sync') showTab('sync'); else location.hash = 'sync';
      }
      return;
    }
    S.review = { imported, fileName: f.name };
    location.hash = 'profile';
    drawProfile();
  } catch (e) { toast(`Could not read ${f.name}: ${e.message}`); }
}

async function loadSample() {
  const p = await (await fetch('data/sample-profile.json')).json();
  if (await setProfile(p)) {
    S.flash = 'Loaded the sample profile (a made-up person). Import your own resume on the Profile tab when you are ready.';
    if (shouldStartTour({ settings: S.settings })) return goTour(0);
    if (location.hash === '#sync') showTab('sync'); else location.hash = 'sync';
  }
}

function exportProfile() {
  const blob = new Blob([JSON.stringify(S.profile, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: 'profile.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---- about --------------------------------------------------------------------

function drawAbout() {
  const el = section('about');
  if (shouldShowWelcome({ profile: S.profile, settings: S.settings, reopened: S.welcomeOpen })) el.append(welcomeEl());
  el.append(h('h2', {}, 'About Resumecho'),
    S.welcomeOpen ? null : h('p', { class: 'row' },
      h('button', { onclick: () => { S.welcomeOpen = true; drawAbout(); } }, 'Show the welcome screen again'),
      S.profile ? h('button', { onclick: () => startTour(true) }, 'Replay the quick tour') : null,
      S.profile && S.settings.checklistDismissed ? h('button', { onclick: async () => { S.settings.checklistDismissed = false; await save('settings'); drawChecklist(); } }, 'Show the setup checklist again') : null),
    h('div', { class: 'panel' },
      h('h3', { style: 'margin-top:0' }, 'Privacy'),
      h('p', {}, 'Your profile, snapshots and tailored versions are stored in this browser only. The app has no server and sends nothing anywhere. It never sees or stores your passwords: you sign in to each site yourself.'),
      h('h3', {}, 'How it treats job sites'),
      h('ul', {}, [
        'It acts only when you click, only on the tab you have open, and fills one field per click.',
        'It never presses Save, Submit or Apply. You review and save.',
        'It reads nothing from the site except the form field it fills, to check the text landed.',
        'Every field has a Copy button, so any site can be set to copy only.',
      ].map((t) => h('li', {}, t))),
      h('p', { class: 'small muted' }, 'Each site has its own terms. Use at your own risk under them. See BRIEF.md for what each site says.'),
      h('h3', {}, 'Skills data'),
      h('p', {}, `The skills list (${SKILLS.length.toLocaleString()} names) is a hand-written list of IT support skills and synonyms, software and tool names from the O*NET database, and knowledge skills from ESCO (the European skills classification). Names that are also ordinary words (such as Swift or Chef) only count when written with capitals.`),
      SKILLS_CREDITS.map((c) => h('p', { class: 'small' }, c)),
      h('p', { class: 'small muted' }, 'What was changed is listed at the top of extension/data/skills-onet.js; tools/build-skills.mjs rebuilds it.'),
      h('h3', {}, 'Licence'),
      h('p', {}, 'Free software under the GNU Affero General Public License v3.0 or later.')));
}

// ---- start ----------------------------------------------------------------------

async function init() {
  mountToggles(document.getElementById('theme-host'));
  S.profile = await store.get('profile');
  S.snapshots = await store.get('snapshots', {});
  S.settings = { ...S.settings, ...(await store.get('settings', {})) };
  S.versions = await store.get('versions', []);
  S.run = await store.get('run', null);
  await loadAccess();
  // The guided run also moves on from the bar on the job site or the popup: follow along.
  if (store.inExtension) chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local' && changes.applications && location.hash.slice(1) === 'applications' && !document.querySelector('#tab-applications form, #tab-applications textarea, #tab-applications input[type=file]')) { drawApps(); return; }
    if (area !== 'local' || !(changes.run || changes.snapshots)) return;
    if (changes.run) S.run = changes.run.newValue ?? null;
    if (changes.snapshots) S.snapshots = changes.snapshots.newValue ?? {};
    if (location.hash.slice(1) === 'sync' || !location.hash) showTab('sync');
  });
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => (location.hash = b.dataset.tab));
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
  showTab(location.hash.slice(1) || 'sync');
}

init();

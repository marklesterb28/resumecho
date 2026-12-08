// Toolbar popup: on a job site's edit page, list that site's fields with Copy and Fill.
// Workflow: click into the field on the page, click the toolbar button, press Fill.
import { h, copy, chip } from './ui.js';
import * as store from './lib/store.js';
import { applyPrefs, loadPrefs } from './lib/theme.js';
import { SITES, SITE_IDS, siteForUrl, FIELD_FINDERS } from './lib/sites.js';
import { render } from './lib/renderers.js';
import { diff } from './lib/diff.js';
import { siteSettings } from './lib/profile.js';
import { datesFor } from './lib/date-detail.js';
import { effectiveMode } from './lib/auto.js';
import { dateSelect } from './missing-ui.js';

const root = document.getElementById('root');
const openApp = () => chrome.runtime.openOptionsPage();

async function main() {
  applyPrefs(document.documentElement, await loadPrefs());
  const profile = await store.get('profile');
  const settings = await store.get('settings', {});
  const snapshots = await store.get('snapshots', {});
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = tab?.url ? siteForUrl(tab.url) : null;

  root.append(h('div', { class: 'row' }, h('div', { class: 'brand' }, h('img', { class: 'logo', src: 'icons/icon.svg', alt: '' }), h('span', {}, 'resum', h('b', {}, 'echo'))), h('span', { class: 'spacer' }), h('button', { onclick: openApp }, 'Open app')));

  if (!profile) {
    root.append(h('p', {}, 'No profile yet. Open the app to import one.'));
    return;
  }
  const run = await store.get('run', null);
  const step = run && !run.finished ? run.steps[run.index] : null;
  if (step) root.append(runBox(run, step, site));
  if (!site) {
    root.append(h('p', { class: 'small' }, 'Open one of your profile edit pages, then click this button again:'),
      h('ul', { class: 'small' }, SITE_IDS.map((id) => h('li', {}, h('a', { href: siteSettings(profile, id).editUrl || SITES[id].editUrl, target: '_blank' }, SITES[id].name)))));
    return;
  }

  const mode = effectiveMode(settings, site.id) === 'copy' ? 'copy' : 'fill'; // level A fills too; its Run lives in the app and the bar
  const r = render(profile, site.id, { dates: datesFor(settings, site.id) });
  const d = diff(r, snapshots[site.id]);
  const changed = new Set(d.changes.map((c) => c.key));
  root.append(h('h3', { style: 'margin:8px 0 2px' }, site.name),
    h('p', { class: 'small muted', style: 'margin:0 0 6px' }, mode === 'fill'
      ? 'Click into a field on the page, open this popup, press Fill. Then check it and press Save on the page yourself.'
      : 'Copy-only mode for this site: copy a field and paste it into the page. (Change this in the app.)'));
  root.append(h('label', { class: 'row small' }, 'Dates ', dateSelect(settings, site.id, async () => { await store.set('settings', settings); location.reload(); })));
  for (const g of r.missing) root.append(h('div', { class: `note small${g.required ? ' bad' : ''}` }, g.reason));
  for (const m of r.reminders.slice(0, 2)) root.append(h('div', { class: 'note small' }, m));

  if (mode === 'fill' && r.fields.some((f) => f.fill)) root.append(await wholeForm(tab, r, step?.site === site.id ? step.entry : null));

  const onlyChanged = d.status === 'changed';
  if (onlyChanged) root.append(h('p', { class: 'small' }, chip(`${d.changes.length} changed`, 'warn'), ' since the last sync. Showing those first.'));
  const fields = [...r.fields].sort((a, b) => Number(changed.has(b.key)) - Number(changed.has(a.key)));

  for (const f of fields) {
    const status = h('div', { class: 'small' });
    const fillBtn = f.fill && mode === 'fill'
      ? h('button', { class: 'primary', onclick: async () => {
          status.replaceChildren('Filling…');
          try {
            // Load the shared fill engine into the page, then call it.
            await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/fill-core.js'] });
            const [res] = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              func: (value, patterns) => globalThis.ResumechoFill.fillInPage(value, patterns),
              args: [f.value, (FIELD_FINDERS[f.fill]?.labels || []).map((re) => re.source)],
            });
            const out = res.result;
            status.replaceChildren(h('div', { class: `note ${out.ok ? (out.readBackOk ? '' : 'warn') : 'bad'}` }, out.ok ? `${out.note} (${out.how})` : out.reason));
          } catch (e) {
            status.replaceChildren(h('div', { class: 'note bad' }, `Could not fill: ${e.message}. Use Copy instead.`));
          }
        } }, 'Fill')
      : null;
    root.append(h('div', { class: `field${changed.has(f.key) && onlyChanged ? ' changed' : ''}` },
      h('div', { class: 'field-head' }, h('strong', {}, f.group === f.label ? f.label : `${f.group} · ${f.label}`),
        f.over ? chip(`${f.over} over`, 'bad') : null, h('span', { class: 'spacer' }),
        h('button', { onclick: () => copy(f.value, f.label) }, 'Copy'), fillBtn),
      h('pre', {}, f.value), status));
  }
}

// Fill whole form: every field of the open form that Resumecho recognises, for one profile
// entry (the intro, or the role the form is for). It never presses Save.
// The guided run's current step, with Saved / Skip and a link to its site.
function runBox(run, step, site) {
  const msg = async (action) => {
    const res = await chrome.runtime.sendMessage({ type: 'resumecho:run', action });
    if (action === 'open') return window.close();
    box.replaceChildren(h('div', { class: `note ${res?.ok ? '' : 'bad'}` }, res?.note || 'Done.'), h('button', { onclick: () => location.reload() }, 'Next step'));
  };
  const box = h('div', { class: 'note' },
    h('strong', {}, `Guided run · ${run.index + 1} of ${run.steps.length}: ${step.siteName} · ${step.group}`),
    h('div', { class: 'small' }, step.removed ? `Delete by hand: ${step.labels.join(', ')}.` : `Update: ${step.labels.join(', ')}. Press Save on the site, then Saved here.`),
    h('div', { class: 'row', style: 'margin-top:4px' },
      step.site !== site?.id ? h('button', { onclick: () => msg('open') }, `Go to ${step.siteName}`) : null,
      h('button', { class: 'primary', onclick: () => msg('saved') }, 'Saved'),
      h('button', { onclick: () => msg('skip') }, 'Skip')));
  return box;
}

async function wholeForm(tab, r, preferEntry = null) {
  const fields = r.fields.filter((f) => f.fill).map(({ key, group, label, value, fill }) => ({ key, group, label, value, fill }));
  const finders = Object.fromEntries(Object.entries(FIELD_FINDERS).map(([t, f]) => [t, f.labels.map((re) => re.source)]));
  const inPage = async (func, args) => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/fill-core.js'] });
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
    return res.result;
  };
  const box = h('div', { class: 'field' });
  const status = h('div', { class: 'small' });
  let plan;
  try {
    plan = await inPage((fl, fi) => globalThis.ResumechoFill.describeForm(fl, fi), [fields, finders]);
  } catch (e) {
    box.append(h('div', { class: 'small muted' }, `Fill whole form is not available on this page (${e.message}).`));
    return box;
  }
  const head = h('div', { class: 'field-head' }, h('strong', {}, 'Fill whole form'));
  box.append(head);
  if (!plan.ok) { box.append(h('div', { class: 'small muted' }, plan.reason)); return box; }

  const cands = plan.candidates;
  const sel = h('select', { 'aria-label': 'Which profile entry this form is for', style: 'flex:1;min-width:0' },
    plan.ambiguous ? h('option', { value: '-' }, 'Pick which entry this form is for…') : null,
    cands.map((c) => h('option', { value: c.id }, `${c.label} (${c.fields.length} field${c.fields.length === 1 ? '' : 's'})`)));
  const list = h('ul', { class: 'small', style: 'margin:4px 0;padding-left:18px' });
  const fillBtn = h('button', { class: 'primary' }, 'Fill');
  const showPlan = () => {
    const c = cands.find((x) => x.id === sel.value);
    fillBtn.disabled = !c || !c.toFill;
    fillBtn.textContent = c ? `Fill ${c.toFill}` : 'Fill';
    list.replaceChildren(...(c ? c.fields.map((f) => h('li', {}, `${f.page} ← ${f.label}${f.same ? ' (already matches)' : ''}`)) : []));
  };
  sel.addEventListener('change', showPlan);
  // During a guided run, the step's entry is the one to fill.
  if (preferEntry != null && cands.some((c) => c.id === preferEntry)) sel.value = preferEntry;
  // Like the button on the page: after a fill, Fill becomes "Undo whole form"; after Undo, Fill again.
  let filled = false;
  fillBtn.addEventListener('click', async () => {
    if (filled) {
      try {
        const u = await inPage(() => globalThis.ResumechoFill.undoForm(), []);
        status.replaceChildren(h('div', { class: `note ${u.ok ? '' : 'bad'}` }, u.ok ? u.note : u.reason));
      } catch (e) {
        status.replaceChildren(h('div', { class: 'note bad' }, `Could not undo: ${e.message}. Use Cancel on the site.`));
      }
      filled = false;
      fillBtn.classList.add('primary');
      sel.disabled = false;
      showPlan();
      return;
    }
    status.replaceChildren('Filling…');
    try {
      const out = await inPage((fl, fi, id) => globalThis.ResumechoFill.fillForm(fl, fi, { id }), [fields, finders, sel.value]);
      status.replaceChildren(h('div', { class: `note ${out.ok ? (out.warn ? 'warn' : '') : 'bad'}` }, out.ok ? out.note : out.reason));
      if (out.canUndo) {
        filled = true;
        fillBtn.textContent = 'Undo whole form';
        fillBtn.classList.remove('primary');
        sel.disabled = true;
      }
    } catch (e) {
      status.replaceChildren(h('div', { class: 'note bad' }, `Could not fill: ${e.message}. Use the fields below.`));
    }
  });
  head.append(h('span', { class: 'spacer' }), fillBtn);
  box.append(h('div', { class: 'row' }, sel), list, status);
  showPlan();
  return box;
}

main();

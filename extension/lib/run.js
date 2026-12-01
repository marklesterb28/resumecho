// Guided run: go through every site you are signed in to that has changes, one edit form at
// a time. For each step the app opens the site's edit page, you open the form it names, fill
// it (Fill whole form fills just that entry), check it and press Save on the site yourself,
// then tell Resumecho "Saved": only that step's fields are marked as synced, and the run
// moves on. It never presses Save and never moves on by itself.
//
// Pure functions here (planRun, markKeysSynced, advance) plus runAction, which the background
// worker calls with the stored state so the app page, the toolbar popup and the bar on the
// job site all share one run.
import { SITES, SITE_IDS } from './sites.js';
import { render } from './renderers.js';
import { diff } from './diff.js';
import { siteSettings } from './profile.js';

/** The entry a rendered field belongs to: "work:acme:2021-01" for a role's fields, '' for page-wide ones. */
export const entryOf = (key) => (key.includes(':') ? key.slice(0, key.lastIndexOf(':')) : '');

/**
 * Steps for a run: [{ site, siteName, group, entry, keys, labels, fillable, removed, mode, editUrl }].
 * One step per edit form (rendered group) with changes, sites in their usual order. Sites not
 * ticked "signed in" are left out and listed in `skippedSites`.
 */
export function planRun(profile, snapshots = {}, settings = {}) {
  const steps = [];
  const skippedSites = [];
  for (const id of SITE_IDS) {
    const r = render(profile, id);
    const d = diff(r, snapshots[id]);
    if (d.status === 'up-to-date') continue;
    if (!settings.signedIn?.[id]) { skippedSites.push(id); continue; }
    const byGroup = new Map();
    for (const c of d.changes) {
      const f = r.fields.find((x) => x.key === c.key);
      const g = c.kind === 'removed' ? '(removed)' : c.group;
      if (!byGroup.has(g)) byGroup.set(g, { keys: [], labels: [], fillable: false, entry: f ? entryOf(f.key) : '' });
      const s = byGroup.get(g);
      s.keys.push(c.key);
      s.labels.push(c.kind === 'removed' ? c.key : c.label);
      if (f?.fill) s.fillable = true;
    }
    for (const [group, s] of byGroup) {
      steps.push({
        site: id, siteName: SITES[id].name, group, entry: s.entry, keys: s.keys, labels: s.labels,
        fillable: s.fillable, removed: group === '(removed)',
        mode: settings.modes?.[id] || SITES[id].mode,
        editUrl: siteSettings(profile, id).editUrl || SITES[id].editUrl,
      });
    }
  }
  return { steps, skippedSites };
}

/** A snapshot where only `keys` take their current value (or are dropped when removed); the rest stay as they were. */
export function markKeysSynced(snap, rendered, keys, takenAt = new Date().toISOString()) {
  const fields = { ...(snap?.fields || {}) };
  for (const key of keys) {
    const f = rendered.fields.find((x) => x.key === key);
    if (f) fields[key] = f.value; else delete fields[key];
  }
  return { takenAt, fields };
}

/** Next state after the current step is saved or skipped. */
export function advance(run, outcome) {
  const results = [...run.results];
  results[run.index] = outcome;
  const index = run.index + 1;
  return { ...run, results, index, finished: index >= run.steps.length };
}

export const currentStep = (run) => (run && !run.finished ? run.steps[run.index] : null);

/**
 * One action on the stored run. io = { get(key, fallback), set(key, value) }.
 * Actions: state | start | saved | skip | stop. Returns { run, step, note }.
 */
export async function runAction(action, io) {
  let run = await io.get('run', null);
  let note = '';
  if (action === 'start') {
    const profile = await io.get('profile');
    if (!profile) return { run: null, step: null, note: 'No profile yet. Import one first.' };
    const { steps, skippedSites } = planRun(profile, await io.get('snapshots', {}), await io.get('settings', {}));
    run = { startedAt: new Date().toISOString(), steps, skippedSites, index: 0, results: [], finished: steps.length === 0 };
    note = steps.length ? '' : 'Nothing to sync on the sites you are signed in to.';
  } else if (action === 'saved' || action === 'skip') {
    const step = currentStep(run);
    if (!step) return { run, step: null, note: 'No guided run is going on.' };
    if (action === 'saved') {
      const profile = await io.get('profile');
      const snapshots = await io.get('snapshots', {});
      snapshots[step.site] = markKeysSynced(snapshots[step.site], render(profile, step.site), step.keys);
      await io.set('snapshots', snapshots);
      note = `${step.siteName} · ${step.group}: marked as synced.`;
    } else note = `${step.siteName} · ${step.group}: skipped, still shows as changed.`;
    run = advance(run, action);
  } else if (action === 'stop') {
    run = null;
    note = 'Guided run stopped. Steps you marked as saved stay synced.';
  }
  if (action !== 'state') await io.set('run', run);
  return { run, step: currentStep(run), note };
}

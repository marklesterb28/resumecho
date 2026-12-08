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
import { entryOf } from './text.js';
import { datesFor } from './date-detail.js';
import { effectiveMode } from './auto.js';
import './interrupts.js'; // classic script: sets globalThis.ResumechoInterrupts

export { entryOf };

/**
 * Steps for a run: [{ site, siteName, group, entry, keys, labels, fillable, removed, mode, editUrl }].
 * One step per edit form (rendered group) with changes, sites in their usual order. Sites not
 * ticked "signed in" are left out and listed in `skippedSites`.
 */
export function planRun(profile, snapshots = {}, settings = {}) {
  const steps = [];
  const skippedSites = [];
  for (const id of SITE_IDS) {
    const r = render(profile, id, { dates: datesFor(settings, id) });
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
      const step = {
        site: id, siteName: SITES[id].name, group, entry: s.entry, keys: s.keys, labels: s.labels,
        fillable: s.fillable, removed: group === '(removed)',
        mode: effectiveMode(settings, id),
        editUrl: siteSettings(profile, id).editUrl || SITES[id].editUrl,
      };
      // Gaps for this entry (ticket 05). A required one leaves its field empty, so an automatic step drops to B.
      const gaps = s.entry ? r.missing.filter((m) => m.entry === s.entry) : [];
      if (gaps.length) step.missing = gaps;
      const required = gaps.find((m) => m.required);
      if (required && step.mode === 'auto') Object.assign(step, { mode: 'fill', modeFrom: 'auto', modeReason: required.reason });
      steps.push(step);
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
  if (isPaused(run)) return run; // a paused run does nothing until Continue, Skip or Stop
  const results = [...run.results];
  results[run.index] = outcome;
  const index = run.index + 1;
  return { ...run, results, index, field: null, finished: index >= run.steps.length };
}

export const currentStep = (run) => (run && !run.finished ? run.steps[run.index] : null);

// ---- interruptions (ticket 04) ----
// run.paused = { kind, message, step, field } while something stopped the run; null otherwise.
// `changed: true` is added when Continue found a different page than the run expects.
// run.field = key of the field the run is on, so Continue resumes there (and a reload keeps it).

export const isPaused = (run) => !!run?.paused;

/** Pause on an interruption { kind, message }. A finished, missing or already paused run is left as it is. */
export function pauseRun(run, interrupt) {
  if (!run || run.finished || isPaused(run)) return run;
  return { ...run, paused: { kind: interrupt.kind, message: interrupt.message, step: run.index, field: run.field ?? null } };
}

const DOWN = { auto: 'fill', fill: 'copy', copy: 'copy' };

/** Skip while paused: the step drops one level (A→B→C) with the reason, the pause clears, the run stays on it. */
function downgradeStep(run) {
  const steps = [...run.steps];
  const s = steps[run.paused.step];
  steps[run.paused.step] = { ...s, mode: DOWN[s.mode] || 'copy', modeFrom: s.modeFrom || s.mode, modeReason: run.paused.reason || run.paused.message };
  return { ...run, steps, paused: null };
}

/**
 * Continue after an interruption. `page` = { url, text, signInForm, formExpected, formBack, valuesHold }
 * read by the content script. Returns { run, note }: resumed (paused cleared), still stopped, or
 * "this page changed" (offer Stop or Skip).
 */
function resumeRun(run, page) {
  if (!page) return { run, note: 'Open the site tab, then press Continue there.' };
  const still = globalThis.ResumechoInterrupts.detect(page, run.steps[run.paused.step].site);
  if (still) return { run: { ...run, paused: { ...run.paused, kind: still.kind, message: still.message, changed: false } }, note: 'Still stopped: ' + still.message };
  if (page.formBack && page.valuesHold) return { run: { ...run, paused: null }, note: 'Back on the form. Carrying on where it stopped.' };
  const message = 'This page changed: the form is not back, or earlier fields lost their values. Skip this step or Stop the run.';
  return { run: { ...run, paused: { ...run.paused, changed: true, message, reason: run.paused.reason || run.paused.message } }, note: message };
}

/**
 * One action on the stored run. io = { get(key, fallback), set(key, value) }.
 * Actions: state | start | saved | skip | stop, plus at | pause | continue (ticket 04, with a
 * `payload`: { field } | { interrupt } | { page }). Returns { run, step, note }.
 */
export async function runAction(action, io, payload = {}) {
  let run = await io.get('run', null);
  let note = '';
  if (action === 'start') {
    const profile = await io.get('profile');
    if (!profile) return { run: null, step: null, note: 'No profile yet. Import one first.' };
    const { steps, skippedSites } = planRun(profile, await io.get('snapshots', {}), await io.get('settings', {}));
    run = { startedAt: new Date().toISOString(), steps, skippedSites, index: 0, field: null, paused: null, results: [], finished: steps.length === 0 };
    note = steps.length ? '' : 'Nothing to sync on the sites you are signed in to.';
  } else if (action === 'at' || action === 'pause' || action === 'continue') {
    if (!currentStep(run)) return { run, step: null, note: 'No guided run is going on.' };
    if (action === 'at') {
      if (!isPaused(run) && payload.field !== undefined) run = { ...run, field: payload.field };
    } else if (action === 'pause') {
      if (payload.interrupt) run = pauseRun(run, payload.interrupt);
    } else if (!isPaused(run)) {
      note = 'The run is not paused.';
    } else ({ run, note } = resumeRun(run, payload.page));
  } else if (action === 'saved' || action === 'skip') {
    const step = currentStep(run);
    if (!step) return { run, step: null, note: 'No guided run is going on.' };
    if (isPaused(run)) {
      if (action === 'saved') note = 'The run is paused. Continue, Skip this step or Stop first.';
      else { run = downgradeStep(run); note = `${step.siteName} · ${step.group}: moved to ${run.steps[run.index].mode === 'copy' ? 'copy' : 'fill'} mode, do it by hand.`; }
    } else {
      if (action === 'saved') {
        const profile = await io.get('profile');
        const snapshots = await io.get('snapshots', {});
        snapshots[step.site] = markKeysSynced(snapshots[step.site], render(profile, step.site, { dates: datesFor(await io.get('settings', {}), step.site) }), step.keys);
        await io.set('snapshots', snapshots);
        note = `${step.siteName} · ${step.group}: marked as synced.`;
      } else note = `${step.siteName} · ${step.group}: skipped, still shows as changed.`;
      run = advance(run, action);
    }
  } else if (action === 'drop') {
    // The automatic run gave up on this step (read-back mismatch, rejected save, Stop): it drops to B with the reason.
    const step = currentStep(run);
    if (!step) return { run, step: null, note: 'No guided run is going on.' };
    const steps = [...run.steps];
    steps[run.index] = { ...step, mode: DOWN[step.mode] || 'copy', modeFrom: step.modeFrom || step.mode, modeReason: payload.reason || 'Automatic step stopped' };
    run = { ...run, steps, paused: null };
    note = `${step.siteName} · ${step.group}: moved to ${run.steps[run.index].mode === 'copy' ? 'copy' : 'fill'} mode. ${payload.reason || ''}`.trim();
  } else if (action === 'stop') {
    run = null;
    note = 'Guided run stopped. Steps you marked as saved stay synced.';
  }
  if (action !== 'state') await io.set('run', run);
  return { run, step: currentStep(run), note };
}

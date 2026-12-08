// Background worker. Two jobs:
//   1. keep the inline Fill button's content scripts in step with the sites you allowed
//      (lib/site-access.js), at install, at browser start and when access changes;
//   2. answer the inline button: "which fields does this page's site have?" It renders your
//      profile for that site here, so the page script never needs the whole profile;
//   3. keep the guided run (lib/run.js), shared by the app page, the popup and the bar on the page.
// Nothing here talks to any server.
import * as store from './lib/store.js';
import { siteForUrl, FIELD_FINDERS } from './lib/sites.js';
import { render } from './lib/renderers.js';
import { diff } from './lib/diff.js';
import { syncScripts } from './lib/site-access.js';
import { shouldOpenOnInstall } from './lib/install.js';
import { runAction, currentStep } from './lib/run.js';
import { effectiveMode } from './lib/auto.js';
import * as applications from './lib/applications.js';
import { nuancesFor, notesFor } from './lib/site-notes.js';
import { jobConfigFor, applySave } from './lib/save-job.js';
import * as R from './lib/reminders.js';
import { load as loadApplications } from './lib/applications.js';

const io = { get: store.get, set: store.set };

// Open the current step's edit page: in the tab the request came from, else in the run's tab
// (reused while it is open), else in a new tab.
async function openStep(fromTabId) {
  const run = await store.get('run', null);
  const step = currentStep(run);
  if (!step) return { ok: false };
  let tabId = fromTabId ?? run.tabId;
  try { if (tabId != null) await chrome.tabs.update(tabId, { url: step.editUrl, active: true }); else throw 0; } catch {
    tabId = (await chrome.tabs.create({ url: step.editUrl })).id;
  }
  await store.set('run', { ...run, tabId });
  return { ok: true };
}

const sync = () => syncScripts().catch((e) => console.warn('Resumecho: could not update the Fill button scripts', e));
chrome.runtime.onInstalled.addListener((details) => {
  sync();
  // First install only: show the welcome screen once, since a new user may never find the toolbar icon.
  if (shouldOpenOnInstall(details)) chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(sync);
// Reminders (lib/reminders.js). The alarms and notifications permissions are optional: the user
// grants them when switching reminders on, so these objects may not exist until then.
const notify = (id, { title, message }) => chrome.notifications.create(`resumecho-app-${id}`, {
  type: 'basic', iconUrl: 'icons/icon-128.png', title, message });
const check = () => R.runReminders({ load: loadApplications, loadSettings: R.loadSettings, loadSent: R.loadSent,
  saveSent: R.saveSent, notify, now: Date.now });
let wired = false;
async function reminders() {
  if (!(await R.hasPermission(chrome.permissions)) || !chrome.alarms || !chrome.notifications) return;
  if (!wired) {
    wired = true;
    chrome.alarms.onAlarm.addListener((a) => { if (a.name === R.ALARM) check().catch(() => {}); });
    chrome.notifications.onClicked.addListener((id) => { if (id.startsWith('resumecho-app-')) chrome.runtime.openOptionsPage(); });
  }
  await R.syncAlarm(chrome.alarms, (await R.loadSettings()).enabled);
  await check();
}
const remind = () => reminders().catch((e) => console.warn('Resumecho: reminders', e));
remind(); // every time the worker wakes, so listeners exist when an alarm fires
chrome.storage.onChanged.addListener((c) => { if (c.reminderSettings || c.applications) remind(); });
chrome.permissions.onAdded.addListener(() => { sync(); remind(); });
chrome.permissions.onRemoved.addListener(sync);

async function fieldsFor(url) {
  const site = siteForUrl(url);
  if (!site) return { ok: false, reason: 'not-a-site' };
  const profile = await store.get('profile');
  if (!profile) return { ok: false, reason: 'no-profile' };
  const settings = await store.get('settings', {});
  const snapshots = await store.get('snapshots', {});
  const r = render(profile, site.id);
  const changed = diff(r, snapshots[site.id]).changes.map((c) => c.key);
  return {
    ok: true,
    site: { id: site.id, name: site.name },
    mode: effectiveMode(settings, site.id),
    fields: r.fields.filter((f) => f.fill).map(({ key, group, label, value, fill, limit, over }) => ({ key, group, label, value, fill, limit, over })),
    changed,
    finders: Object.fromEntries(Object.entries(FIELD_FINDERS).map(([type, f]) => [type, f.labels.map((re) => re.source)])),
  };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg?.type === 'resumecho:fields') {
    fieldsFor(sender.tab?.url || msg.url).then(reply, (e) => reply({ ok: false, reason: String(e.message || e) }));
    return true; // reply comes later
  }
  if (msg?.type === 'resumecho:run') {
    const done = (x) => reply({ ok: true, ...x });
    const fail = (e) => reply({ ok: false, note: String(e.message || e) });
    // From the bar on a job site: open the next page in that tab. From the app page (also a tab) or
    // the popup: never navigate away from the app; use the run's own tab.
    const fromSite = sender.tab && !String(sender.url || '').startsWith(chrome.runtime.getURL(''));
    if (msg.action === 'open') openStep(fromSite ? sender.tab.id : undefined).then(done, fail);
    else runAction(msg.action, io, msg.payload).then(done, fail);
    return true;
  }
  // Save this job (tracker ticket 4): the page asks where the job ad is, then sends what it read on the user's click.
  if (msg?.type === 'resumecho:job-config') {
    reply(jobConfigFor(sender.tab?.url));
    return false;
  }
  if (msg?.type === 'resumecho:save-job') {
    (async () => {
      const r = applySave(await applications.load(), msg, sender.tab?.url);
      if (r.ok && !r.duplicate) await applications.save(r.state);
      reply({ ok: r.ok, duplicate: !!r.duplicate, reason: r.reason });
    })().catch((e) => reply({ ok: false, reason: String(e.message || e) }));
    return true;
  }
  // Guidance (ticket 06): the site's nuances and the master profile's jobs. Carries no page text in.
  if (msg?.type === 'resumecho:guidance') {
    (async () => {
      const site = siteForUrl(sender.tab?.url || msg.url);
      if (!site) return { ok: false, reason: 'not-a-site' };
      const profile = await store.get('profile');
      const jobs = (profile?.work || []).map((w) => ({
        title: w.position || '', company: w.name || '', startYear: Number(String(w.startDate || '').slice(0, 4)) || null,
        endYear: Number(String(w.endDate || '').slice(0, 4)) || null,
      })).filter((j) => j.title && j.company);
      return { ok: true, siteId: site.id, nuances: nuancesFor(site.id), entryList: notesFor(site.id)?.entryList || null, jobs };
    })().then(reply, (e) => reply({ ok: false, reason: String(e.message || e) }));
    return true;
  }
  if (msg?.type === 'resumecho:open-app') {
    chrome.runtime.openOptionsPage();
    return false;
  }
  return false;
});


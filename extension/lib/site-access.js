// Per-site access for the inline Fill button.
//
// The extension installs with no site access. On the Sync tab you can turn on "Fill button
// on the page" per site; the browser then asks you to allow that one site. Only on sites you
// allowed does the small content script (lib/fill-core.js + inline.js) run, and it does
// nothing until you click into a field it recognises. Turning it off removes the access.
//
// Permission granted = button on: the registered content scripts are kept in step with the
// granted permissions (also when you remove access from the browser's own extension page).
import { SITES, SITE_IDS } from './sites.js';

const api = typeof chrome !== 'undefined' ? chrome : null;
const scriptId = (id) => `resumecho-inline-${id}`;

/** Match patterns for one site: the domain and every subdomain, http and https. */
export const originsFor = (id) => SITES[id].hosts.map((host) => `*://*.${host}/*`);

export const available = () => Boolean(api?.permissions?.contains && api?.scripting?.registerContentScripts);

export async function hasAccess(id) {
  if (!available()) return false;
  return api.permissions.contains({ origins: originsFor(id) });
}

/** Ask the browser for one site. Must run from a click (a user gesture). Returns true if allowed. */
export async function requestAccess(id) {
  if (!available()) return false;
  const ok = await api.permissions.request({ origins: originsFor(id) });
  if (ok) await syncScripts();
  return ok;
}

/** Ask for every site in one browser prompt (a chain of prompts would lose the click). */
export async function requestAll() {
  if (!available()) return false;
  const ok = await api.permissions.request({ origins: SITE_IDS.flatMap(originsFor) });
  if (ok) await syncScripts();
  return ok;
}

export async function removeAccess(id) {
  if (!available()) return;
  await api.permissions.remove({ origins: originsFor(id) });
  await syncScripts();
}

/** Register the inline script on exactly the sites that have access; unregister the rest. */
export async function syncScripts() {
  if (!available()) return;
  const registered = new Set((await api.scripting.getRegisteredContentScripts()).map((s) => s.id));
  for (const id of SITE_IDS) {
    const want = await hasAccess(id);
    const have = registered.has(scriptId(id));
    if (want && !have) {
      await api.scripting.registerContentScripts([{
        id: scriptId(id),
        matches: originsFor(id),
        js: ['lib/fill-core.js', 'lib/job-read.js', 'lib/interrupts.js', 'lib/auto-page.js', 'inline.js', 'lib/guidance.js', 'guide.js'],
        runAt: 'document_idle',
        allFrames: false,
      }]);
    } else if (!want && have) {
      await api.scripting.unregisterContentScripts({ ids: [scriptId(id)] });
    }
  }
}

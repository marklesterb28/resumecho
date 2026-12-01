// "Save this job": turns what the page button sent into an application record (tracker ticket 4).
// Pure: the background worker loads the state, calls this, and saves the result. The site and the
// address come from the tab the message came from, never from what the page claims.
import { addApplication } from './applications.js';
import { siteForUrl } from './sites.js';
import { jobFor } from './site-notes.js';

const text = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const bare = (u) => String(u || '').split('#')[0];

/** The job data for the page the message came from, or null on a site we do not know. */
export function jobConfigFor(tabUrl) {
  const site = siteForUrl(tabUrl);
  const job = site && jobFor(site.id);
  return job ? { ok: true, site: { id: site.id, name: site.name }, job } : { ok: false };
}

/** → { state, ok, duplicate?, item? }. A job already saved from the same address is not added twice. */
export function applySave(state, msg, tabUrl, now = Date.now()) {
  const site = siteForUrl(tabUrl);
  if (!site) return { state, ok: false, reason: 'unknown-site' };
  // A side panel keeps the list page's address, so the job's own link (if on this same site) names it.
  const link = bare(msg?.link);
  let url = bare(tabUrl);
  if (/^https?:\/\//i.test(link) && siteForUrl(link)?.id === site.id) url = link;
  const title = text(msg?.title, 300);
  const company = text(msg?.company, 300);
  if (!title && !company) return { state, ok: false, reason: 'empty' };
  const same = state.items.find((i) => bare(i.url) === url);
  if (same) return { state, ok: true, duplicate: true, item: same };
  const r = addApplication(state, { title, company, site: site.id, url, adText: text(msg?.adText, 50000) }, now);
  return { state: r.state, ok: true, item: r.item };
}

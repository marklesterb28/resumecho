// Per-site facts: where the edit pages are and how the fill adapter finds each field.
// Kept as data so a site change is a data change. Limits, text formats and quirks live in
// site-notes.js; `limits` here is read from there.
//
// Limits marked verified:false are best known values that still need checking on
// the live site; the renderer warns on them but they are not authoritative.
//
// mode: 'fill'  user clicks Fill, the extension fills the focused or matched field, the user saves.
//       'copy'  no automation by default; copy buttons only (user can opt in to fill).

import { limitsFor } from './site-notes.js';

export const SITES = {
  linkedin: {
    id: 'linkedin',
    limits: limitsFor('linkedin'),
    name: 'LinkedIn',
    hosts: ['linkedin.com'],
    editUrl: 'https://www.linkedin.com/in/me/',
    mode: 'fill',
    terms: 'User Agreement §8.2 bans bots and extensions that automate activity. The extension fills only on your click and never saves.',
    reminders: [
      'Every edit form has "Notify network": check it is OFF before you press Save.',
      'Long text typed into LinkedIn can lose letters: read the field back before saving (the extension checks this for you).',
    ],
  },
  indeed: {
    id: 'indeed',
    limits: limitsFor('indeed'),
    name: 'Indeed',
    hosts: ['indeed.com'],
    editUrl: 'https://profile.indeed.com/resume',
    mode: 'fill',
    terms: 'Terms bar automating Indeed Apply. The extension never touches Apply and fills only your own profile form on your click.',
    reminders: [
      'Indeed has no projects section: projects go in "Additional Info" as bullets.',
      'Certifications have no URL field: the description ends with "Verify: <url>".',
    ],
  },
  upwork: {
    id: 'upwork',
    limits: limitsFor('upwork'),
    name: 'Upwork',
    hosts: ['upwork.com'],
    // Redirects to the signed-in freelancer's own profile, where title and overview are edited
    // (checked live 2026-11-25; settings/profile has neither).
    editUrl: 'https://www.upwork.com/freelancers/',
    mode: 'fill',
    terms: 'Terms bar robots and anything faster than a human. One field per click, you press Save.',
    reminders: [
      'After a fill, Save may not register: type a space then Backspace in the field.',
      'Portfolio items and their thumbnails are edited by hand.',
    ],
  },
  seek: {
    id: 'seek',
    limits: limitsFor('seek'),
    name: 'SEEK / Jobstreet / Jobsdb',
    hosts: ['seek.com.au', 'seek.co.nz', 'seek.com', 'jobstreet.com', 'jobsdb.com'],
    editUrl: 'https://www.seek.com.au/profile/me',
    mode: 'fill',
    terms: 'Terms bar robots and automated data gathering. The extension reads nothing but the form you are editing.',
    reminders: [
      'One profile is shared by SEEK AU/NZ, Jobstreet and Jobsdb: edit once, spot-check one other site.',
      'Upload the new resume PDF and delete the old copy.',
      'No website field and no URL field on certifications: the description says "Verify: <url>".',
    ],
  },
  onlinejobs: {
    id: 'onlinejobs',
    limits: limitsFor('onlinejobs'),
    name: 'OnlineJobs.ph',
    hosts: ['onlinejobs.ph'],
    // www.onlinejobs.ph/jobseekers/info redirects to an error page (checked live 2026-11-30); Edit Profile is on this dashboard.
    editUrl: 'https://v2.onlinejobs.ph/jobseekers',
    mode: 'copy',
    terms: 'Terms of Use §7.4: use the site "without the use of any automated means". Copy mode by default.',
    reminders: [
      'URLs in the description show as "----------" to non-Pro visitors; keep the text readable without them.',
      'Use UPDATE RESUME on the dashboard to replace the uploaded PDF.',
    ],
  },
};

export const SITE_IDS = Object.keys(SITES);

/** Which site a page URL belongs to, or null. */
export function siteForUrl(url) {
  let host;
  try { host = new URL(url).hostname; } catch { return null; }
  return Object.values(SITES).find((s) => s.hosts.some((h) => host === h || host.endsWith('.' + h))) || null;
}

/**
 * How the fill adapter looks for a field, by field type. Tried in order inside an
 * open dialog first, then the whole page. When nothing matches, the extension fills
 * the field you clicked into last (the focused field) instead of guessing.
 */
// Labels seen on the live edit pages (2026-11-25):
//   LinkedIn  intro "Headline"; About "About"; position "Job title*", "Organization", "Location",
//             "Highlights, maximum 2,000 characters" (rich-text editor)
//   Upwork    "Your title *" (maxlength 70), "Profile overview" (maxlength 5000)
//   Indeed    "Summary" (rich text); experience "Job title", "Company", "Location", "Description"
//   Jobstreet "Summary"; career history "Job title", "Company name", "Description (recommended)"
//   OnlineJobs "Profile description*"
export const FIELD_FINDERS = {
  headline: { labels: [/^headline/i, /^title/i, /^your title/i, /professional title/i] },
  about: { labels: [/^about/i, /^summary/i, /overview/i, /personal summary/i, /description/i] },
  title: { labels: [/^title/i, /job title/i, /role/i, /position/i] },
  company: { labels: [/company/i, /organi[sz]ation/i, /employer/i] },
  description: { labels: [/description/i, /^highlights/i, /summary/i, /responsibilit/i] },
  location: { labels: [/location/i, /city/i] },
};

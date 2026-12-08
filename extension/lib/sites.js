// Per-site facts: where the edit pages are and how the fill adapter finds each field.
// Kept as data so a site change is a data change. Limits, text formats and quirks live in
// site-notes.js; `limits` here is read from there.
//
// Limits marked verified:false are best known values that still need checking on
// the live site; the renderer warns on them but they are not authoritative.
//
// mode: 'fill'  user clicks Fill, the extension fills the focused or matched field, the user saves.
//       'auto'  level A: the run fills, presses Save only, and reads back, at human pace. Only counts
//               after the user accepts that site's risk notice (lib/auto.js effectiveMode).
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
    terms: 'User Agreement §8.2 bans bots and extensions that automate activity. By default the extension fills only on your click and you press Save. In automatic mode (your choice, per site) it also presses Save for you, so your account may be restricted: that risk is yours.',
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
//   LinkedIn forms (docs/research/linkedin-fields.md, measured 2026-12-07): education "School", "Degree",
//             "Field of study", "Start date", "End date", "Grade, maximum 80 characters", "Activities and
//             societies, maximum 500 characters"; certification "Name", "Issuing organization", "Credential ID",
//             "Credential URL"; project "Project name"; language "Language", "Proficiency level"; skill "Skill";
//             contact "Address", "Website URL", "Website type"; course, award, publication, test score, volunteer.
//
// One rule: every pattern is anchored to the start of the label, and no label reaches two keys
// (test/linkedin-render.test.js checks a table of real labels). A finder sees a label, not a form, so a
// label shared by several forms ("Title", "Organization") reaches one key; the filler knows which form is open.
export const FIELD_FINDERS = {
  headline: { labels: [/^headline/i, /^your title/i, /^professional title/i] },
  about: { labels: [/^about/i, /^summary/i, /^profile overview/i, /^overview/i, /^personal summary/i, /^profile description/i] },
  title: { labels: [/^(job )?title/i, /^position/i, /^role/i] },
  company: { labels: [/^company/i, /^organi[sz]ation\b/i, /^employer/i] },
  description: { labels: [/^description/i, /^highlights/i, /^responsibilit/i] },
  location: { labels: [/^location(?! type)/i, /^city/i] },
  locationType: { labels: [/^location type/i] },
  employmentType: { labels: [/^employment type/i] },
  school: { labels: [/^school/i] },
  degree: { labels: [/^degree/i] },
  fieldOfStudy: { labels: [/^field of study/i] },
  grade: { labels: [/^grade/i] },
  activities: { labels: [/^activities/i] },
  startDate: { labels: [/^start date/i] },
  endDate: { labels: [/^end date/i] },
  issueDate: { labels: [/^issue date/i] },
  expirationDate: { labels: [/^expiration date/i] },
  publicationDate: { labels: [/^publication date/i] },
  current: { labels: [/^i am currently (working|volunteering)/i] },
  credentialName: { labels: [/^name\*?$/i] },
  issuer: { labels: [/^issuing/i, /^issuer/i] },
  credentialId: { labels: [/^credential id/i] },
  credentialUrl: { labels: [/^credential url/i] },
  projectName: { labels: [/^project name/i] },
  courseName: { labels: [/^course name/i] },
  courseNumber: { labels: [/^number/i] },
  publisher: { labels: [/^publication\/publisher/i, /^publisher/i] },
  publicationUrl: { labels: [/^publication url/i] },
  score: { labels: [/^score/i] },
  cause: { labels: [/^cause/i] },
  skill: { labels: [/^skill\b/i] },
  language: { labels: [/^language\b/i] },
  proficiency: { labels: [/^proficiency/i] },
  address: { labels: [/^address/i] },
  website: { labels: [/^website url/i] },
  websiteType: { labels: [/^website type/i] },
};

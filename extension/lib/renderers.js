// Per-site renderers: master profile -> the text each site's form wants, within its limits.
// render(profile, siteId, opts) -> { site, fields: Field[], warnings: Gap[], missing: Gap[], reminders: string[] }
//
// Gap = { key, entry, group?, label?, required, reason }
//   warnings: something was changed or cut to fit (a limit, a missing month); the field still renders.
//   missing:  something the site asks for that the profile does not have. A required gap leaves the
//             field empty and drops the run step to level B; an optional one is skipped and noted.
//   opts.dates: 'full' | 'month-year' | 'year', how much of a date is filled (date-detail.js).
//
// Field = { key, group, label, value, fill?, control?, limit?, over? }
//   key    stable id used by the diff ("about", "work:cognizant:2021-10:description")
//   fill   which kind of form field this goes into (see FIELD_FINDERS); absent = copy only
//   control how the field is filled: text, rich, select, typeahead, checkbox, date-pair, radio (LinkedIn sets
//          it). A date-pair value is ISO "YYYY-MM", or "YYYY" when the profile has no month; a checkbox is "true".
//
// Site-adaptive tailoring (fit.js, site-notes.js): each site's text follows that site's notes
// (limits, bullet marks, place-only City) and leans toward the user's preferred roles. The free
// tier only picks, orders and trims the user's own words; `opts.rewrite` is the seam for Pro.

import { SITES } from './sites.js';
import { fieldNote } from './site-notes.js';
import { fitBullets, fitSentences, newWords, preferredRoles, profileWords, rankBy, relevance, roleTerms } from './fit.js';
import { forSite, siteSettings, skillNames, sortedWork, workKey } from './profile.js';
import { entryOf, findUrls, fmtMonth, fmtRange, stripUrls } from './text.js';
import { dateDetail } from './date-detail.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

class Out {
  constructor(siteId, profile, opts = {}) {
    this.site = SITES[siteId];
    this.fields = [];
    this.warnings = [];
    this.missing = [];
    this.dates = opts.dates;
    this.reminders = [...this.site.reminders];
    this.profile = profile;
    this.roles = preferredRoles(profile);
    this.terms = roleTerms(this.roles);
    this.rewrite = opts.rewrite || null;
  }

  /** How well some of the user's text matches their preferred roles (0 when none are set). */
  score(text) {
    return relevance(text, this.terms);
  }

  /** Pro seam: pass text through the user's own rewriter, if one is set, and report new words. */
  reword(text, field) {
    if (!this.rewrite || !text) return text;
    const out = this.rewrite(text, { site: this.site.id, field, roles: this.roles });
    if (typeof out !== 'string' || !out.trim()) return text;
    this.known ||= profileWords(this.profile);
    const added = newWords(out, this.profile, this.known);
    if (added.length) this.warn(`${field}: the rewrite added words that are not in your profile (${added.slice(0, 8).join(', ')}). Check them before you save.`);
    return out;
  }

  /** A warning: { key, entry, required: false, reason }. `key` is the field it is about, '' for page-wide. */
  warn(reason, key = '') {
    this.warnings.push({ key, entry: entryOf(key), required: false, reason });
  }

  /** The profile has no value for something the site asks for. Nothing is invented. */
  need(key, group, label, required, reason) {
    this.missing.push({ key, entry: entryOf(key), group, label, required, reason });
  }

  /** A date-pair field at the chosen detail. A profile date with no month fills the year and warns. */
  date(key, group, label, iso, fill) {
    const d = dateDetail(iso, this.dates, 'month-year');
    if (d.warning) this.warn(`${label}: ${d.warning}, so only the year is filled.`, key);
    this.add(key, group, label, d.value, { fill, control: 'date-pair' });
  }

  add(key, group, label, value, { fill, control, limitKey } = {}) {
    if (value === undefined || value === null || value === '') return;
    let text = Array.isArray(value) ? value.join('\n') : String(value);
    const limit = limitKey ? this.site.limits[limitKey] : undefined;
    if (limit?.noLinks && findUrls(text).length) {
      this.warn(`${label}: ${this.site.name} rejects links here, so ${findUrls(text).length} link(s) were removed.`, key);
      text = stripUrls(text);
    }
    const field = { key, group, label, value: text };
    if (fill) field.fill = fill;
    if (control) field.control = control;
    // Free text over the limit loses whole sentences from the end; a one-line field is only flagged.
    if (limit?.max && text.length > limit.max && fieldNote(this.site.id, limitKey).format === 'paragraph') {
      const fit = fitSentences(text, limit.max);
      if (fit.fits && fit.dropped.length) {
        text = fit.text;
        field.value = text;
        this.warn(`${label}: left out the last ${plural(fit.dropped.length, 'sentence')} to fit ${this.site.name}'s limit of ${limit.max} characters, starting "${fit.dropped[0].slice(0, 60)}".`, key);
      }
    }
    if (limit?.max) {
      field.limit = limit.max;
      if (text.length > limit.max) {
        field.over = text.length - limit.max;
        this.warn(`${label}: ${text.length} characters, ${field.over} over ${this.site.name}'s limit of ${limit.max}${limit.verified ? '' : ' (limit not yet verified)'}. Shorten it in the master profile or set a ${this.site.id} override.`, key);
      }
    }
    this.fields.push(field);
  }

  result() {
    return { site: this.site.id, fields: this.fields, warnings: this.warnings, missing: this.missing, reminders: this.reminders };
  }
}

// ---- shared pieces ----------------------------------------------------------

function headline(p, siteId) {
  const own = siteSettings(p, siteId).headline;
  if (own) return own;
  const swap = fieldNote(siteId, 'headline').swap || {};
  return Object.entries(swap).reduce((s, [from, to]) => s.split(from).join(to), p.basics.label);
}

function summary(p, siteId) {
  return siteSettings(p, siteId).summary || p.basics.summary;
}

function location(p, siteId) {
  const o = siteSettings(p, siteId).location;
  if (o) return o;
  const l = p.basics.location || {};
  return [l.city, l.region, l.countryCode === 'PH' ? 'Philippines' : l.countryCode].filter(Boolean).join(', ');
}

/** Skill names for a site, the ones matching the preferred roles first, within the site's item limit. */
function addSkills(out, p, group, label, opts) {
  const note = fieldNote(out.site.id, 'skills');
  let names = rankBy(skillNames(p, out.site.id), (s) => out.score(s));
  if (note.maxItems && names.length > note.maxItems) {
    out.warn(`Skills: ${names.length}, ${out.site.name} allows ${note.maxItems}. Left out the last ${names.length - note.maxItems}${out.roles.length ? ' (least related to your preferred roles)' : ''}.`, 'skills');
    names = names.slice(0, note.maxItems);
  }
  out.add('skills', group, typeof label === 'function' ? label(names.length) : label, names, opts);
}

/** A role's bullets, most relevant to the preferred roles first (reworded only by a Pro rewriter). */
function rankedHighlights(out, w) {
  return rankBy((w.highlights || []).map((h) => out.reword(h, `${w.position} | ${w.name}: bullet`)), (h) => out.score(h));
}

/** How well a whole role matches the preferred roles; the job title counts double. */
function roleScore(out, w) {
  return 2 * out.score(w.position) + out.score([w.summary, ...(w.highlights || [])].filter(Boolean).join('\n'));
}

/** What LinkedIn's Experience form asks for that the profile may lack. Nothing is invented. */
function linkedinWorkGaps(out, raw, w, k, group) {
  if (!w.startDate) out.need(`${k}:start`, group, 'Start date', true, `LinkedIn asks for a start date for ${group}; your profile has none`);
  const kinds = [['employmentType', 'an employment type', 'Employment type'], ['locationType', 'a location type', 'Location type']];
  for (const [id, phrase, label] of kinds) {
    const v = raw[`x-${id}`];
    if (v) out.add(`${k}:${id}`, group, label, v, { fill: id, control: 'select' });
    else out.need(`${k}:${id}`, group, label, false, `LinkedIn asks for ${phrase} for ${group}; your profile has none`);
  }
}

function addWork(out, p, siteId, { limitKey = 'work.description', descControl } = {}) {
  const mark = fieldNote(siteId, limitKey).mark || '• ';
  const cityOnly = fieldNote(siteId, 'work.location').format === 'place-only';
  const max = out.site.limits[limitKey]?.max;
  for (const raw of sortedWork(p)) {
    const w = forSite(raw, siteId);
    if (!w) continue;
    const k = workKey(raw);
    const group = `${w.position} | ${w.name}`;
    out.add(`${k}:title`, group, 'Title', w.position, { fill: 'title', limitKey: 'work.title' });
    out.add(`${k}:company`, group, 'Company', w.name, { fill: 'company' });
    // A City box (Upwork) takes a place only: "Miami, FL (remote)" becomes "Miami, FL", "Remote" is left out.
    const loc = cityOnly ? String(w.location || '').replace(/\s*\(remote\)\s*/i, '').replace(/^remote$/i, '').trim() : w.location;
    if (loc) out.add(`${k}:location`, group, cityOnly ? 'City' : 'Location', loc, { fill: 'location' });
    out.add(`${k}:dates`, group, 'Dates', fmtRange(dateDetail(w.startDate, out.dates).value, dateDetail(w.endDate, out.dates).value));
    if (siteId === 'linkedin') linkedinWorkGaps(out, raw, w, k, group);
    // A lead line or two, then the bullets; over the limit, whole bullets go from the bottom.
    const fit = fitBullets({
      lead: [w.firstLine, out.reword(w.summary, `${group}: summary`)].filter(Boolean),
      bullets: rankedHighlights(out, w),
      mark,
      max,
    });
    if (fit.dropped.length) {
      out.warn(`${group}: left out ${plural(fit.dropped.length, 'bullet')} ${out.roles.length ? 'least related to your preferred roles' : 'from the end'} to fit ${out.site.name}'s limit of ${max} characters: ${fit.dropped.map((d) => `"${d.slice(0, 50)}"`).join(', ')}.`, `${k}:description`);
    }
    out.add(`${k}:description`, group, 'Description', fit.text, { fill: 'description', control: descControl, limitKey });
  }
}

function languages(p, siteId) {
  const map = siteSettings(p, siteId).languageNames || {};
  return (p.languages || []).map((l) => `${map[l.language] || l.language}: ${l.fluency}`);
}

function certLines(p, { verifyInText }) {
  return (p.certificates || []).map((c) => {
    const parts = [`${c.name} (${c.issuer}, ${fmtMonth(c.date)})`];
    if (c['x-credentialId']) parts.push(`Credential ID ${c['x-credentialId']}`);
    if (c.url && verifyInText) parts.push(`Verify: ${c.url}`);
    else if (c.url) parts.push(c.url);
    return parts.join(' · ');
  });
}

function education(p, siteId) {
  return (p.education || []).map((raw) => forSite(raw, siteId)).filter(Boolean).map((e) =>
    [e.studyType, e.area, e.institution].filter(Boolean).join(', ') +
    (e.startDate ? ` (${fmtMonth(e.startDate)} – ${fmtMonth(e.endDate) || 'Present'})` : ''));
}

function projectText(pr, { withUrl = true } = {}) {
  const desc = pr.description || '';
  return withUrl && pr.url ? `${desc} ${pr.url}`.trim() : desc;
}

// ---- sites ------------------------------------------------------------------

function linkedin(p, opts) {
  const out = new Out('linkedin', p, opts);
  out.add('headline', 'Intro', 'Headline', headline(p, 'linkedin'), { fill: 'headline', control: 'rich', limitKey: 'headline' });
  out.add('location', 'Intro', 'Location', location(p, 'linkedin'), { fill: 'location' });
  out.add('about', 'About', 'About', out.reword(summary(p, 'linkedin'), 'About'), { fill: 'about', control: 'rich', limitKey: 'about' });
  addWork(out, p, 'linkedin', { descControl: 'rich' });
  addSkills(out, p, 'Skills', (n) => `Skills (${n})`, { fill: 'skill', control: 'typeahead' });
  (p.education || []).map((raw) => forSite(raw, 'linkedin')).filter(Boolean).forEach((e) => {
    const k = `edu:${e.institution}:${e.startDate || e.endDate || ''}`;
    const g = `Education: ${e.institution}`;
    out.add(`${k}:school`, g, 'School', e.institution, { fill: 'school', control: 'typeahead' });
    out.add(`${k}:degree`, g, 'Degree', e.studyType, { fill: 'degree', control: 'typeahead' });
    out.add(`${k}:field`, g, 'Field of study', e.area, { fill: 'fieldOfStudy', control: 'typeahead' });
    out.date(`${k}:start`, g, 'Start date', e.startDate, 'startDate');
    out.date(`${k}:end`, g, 'End date', e.endDate, 'endDate');
    out.add(`${k}:grade`, g, 'Grade', e.score, { fill: 'grade', control: 'text', limitKey: 'education.grade' });
    out.add(`${k}:activities`, g, 'Activities and societies', e['x-activities'], { fill: 'activities', control: 'text', limitKey: 'education.activities' });
    out.add(`${k}:description`, g, 'Description', e['x-description'], { fill: 'description', control: 'text', limitKey: 'education.description' });
  });
  (p.certificates || []).forEach((c) => {
    const g = `Certification: ${c.name}`;
    const k = `cert:${c.name}`;
    out.add(`${k}:name`, g, 'Name', c.name, { fill: 'credentialName', control: 'typeahead' });
    out.add(`${k}:issuer`, g, 'Issuing organization', c.issuer, { fill: 'issuer', control: 'typeahead' });
    if (!c.issuer) out.need(`${k}:issuer`, g, 'Issuing organization', true, `LinkedIn asks for an issuing organization for ${c.name}; your profile has none`);
    if (!c.date) out.need(`${k}:issued`, g, 'Issue date', false, `LinkedIn asks for an issue date for ${c.name}; your profile has none`);
    out.date(`${k}:issued`, g, 'Issue date', c.date, 'issueDate');
    out.date(`${k}:expires`, g, 'Expiration date', c['x-expires'], 'expirationDate');
    out.add(`${k}:id`, g, 'Credential ID', c['x-credentialId'], { fill: 'credentialId', control: 'text', limitKey: 'cert.credentialId' });
    out.add(`${k}:url`, g, 'Credential URL', c.url, { fill: 'credentialUrl', control: 'text' });
  });
  (p.projects || []).forEach((pr) => {
    const g = `Project: ${pr.name}`;
    const k = `project:${pr.name}`;
    out.add(`${k}:name`, g, 'Project name', pr.name, { fill: 'projectName', control: 'text', limitKey: 'project.name' });
    // Still going: a start date and no end date. The form's checkbox hides the end date.
    out.add(`${k}:ongoing`, g, 'I am currently working on this project', pr.startDate && !pr.endDate ? 'true' : '', { fill: 'current', control: 'checkbox' });
    out.date(`${k}:start`, g, 'Start date', pr.startDate, 'startDate');
    out.date(`${k}:end`, g, 'End date', pr.endDate, 'endDate');
    out.add(`${k}:description`, g, 'Description', projectText(pr), { fill: 'description', control: 'text', limitKey: 'project.description' });
  });
  linkedinLanguages(out, p);
  linkedinExtras(out, p);
  return out.result();
}

/** LinkedIn's five proficiency levels, in the form's order. */
const LINKEDIN_LEVELS = ['Elementary', 'Limited working', 'Professional working', 'Full professional', 'Native or bilingual'];

/** One Language form per language. A level that is not one of the five is never guessed: the user chooses it. */
function linkedinLanguages(out, p) {
  const names = siteSettings(p, 'linkedin').languageNames || {};
  for (const l of p.languages || []) {
    const name = names[l.language] || l.language;
    const g = `Language: ${name}`;
    const level = LINKEDIN_LEVELS.find((x) => x.toLowerCase() === String(l.fluency || '').trim().toLowerCase());
    out.add(`lang:${name}:language`, g, 'Language', name, { fill: 'language', control: 'typeahead' });
    out.add(`lang:${name}:proficiency`, g, 'Proficiency level', level, { fill: 'proficiency', control: 'select' });
    if (!level) {
      out.need(`lang:${name}:proficiency`, g, 'Proficiency level', true, `${name}: "${l.fluency || 'no level'}" is not one of LinkedIn's proficiency levels. Choose one yourself: ${LINKEDIN_LEVELS.join(', ')}.`);
    }
  }
}

/** The other Add-section forms (doc section 11). Each renders only when the master profile has that data. */
function linkedinExtras(out, p) {
  const text = (k, g, label, v, fill, limitKey) => out.add(k, g, label, v, { fill, control: 'text', limitKey });
  const date = (k, g, label, v, fill) => out.date(k, g, label, v, fill);
  for (const a of p.awards || []) {
    const k = `award:${a.title}`, g = `Award: ${a.title}`;
    text(`${k}:title`, g, 'Title', a.title, 'title', 'award.title');
    text(`${k}:issuer`, g, 'Issuer', a.awarder, 'issuer', 'award.issuer');
    date(`${k}:date`, g, 'Issue date', a.date, 'issueDate');
    text(`${k}:description`, g, 'Description', a.summary, 'description', 'award.description');
  }
  for (const c of p['x-courses'] || []) {
    const k = `course:${c.name}`, g = `Course: ${c.name}`;
    text(`${k}:name`, g, 'Course name', c.name, 'courseName', 'course.name');
    text(`${k}:number`, g, 'Number', c.number, 'courseNumber', 'course.number');
  }
  for (const b of p.publications || []) {
    const k = `pub:${b.name}`, g = `Publication: ${b.name}`;
    text(`${k}:title`, g, 'Title', b.name, 'title', 'publication.title');
    text(`${k}:publisher`, g, 'Publication/Publisher', b.publisher, 'publisher', 'publication.publisher');
    // A plain text box with a date picker, not a Month and Year pair.
    text(`${k}:date`, g, 'Publication date', dateDetail(b.releaseDate, out.dates).value, 'publicationDate');
    text(`${k}:url`, g, 'Publication URL', b.url, 'publicationUrl');
    text(`${k}:description`, g, 'Description', b.summary, 'description', 'publication.description');
  }
  for (const t of p['x-testScores'] || []) {
    const k = `test:${t.name}`, g = `Test score: ${t.name}`;
    text(`${k}:title`, g, 'Title', t.name, 'title', 'testScore.title');
    if (!t.score) out.need(`${k}:score`, g, 'Score', true, `LinkedIn asks for a score for ${t.name}; your profile has none`);
    text(`${k}:score`, g, 'Score', t.score, 'score', 'testScore.score');
    date(`${k}:date`, g, 'Date', t.date, 'issueDate');
    text(`${k}:description`, g, 'Description', t.description, 'description', 'testScore.description');
  }
  for (const v of p.volunteer || []) {
    const k = `volunteer:${v.organization}`, g = `Volunteer: ${v.organization}`;
    text(`${k}:org`, g, 'Organization', v.organization, 'company');
    text(`${k}:role`, g, 'Role', v.position, 'title');
    out.add(`${k}:ongoing`, g, 'I am currently volunteering in this role', v.startDate && !v.endDate ? 'true' : '', { fill: 'current', control: 'checkbox' });
    date(`${k}:start`, g, 'Start date', v.startDate, 'startDate');
    date(`${k}:end`, g, 'End date', v.endDate, 'endDate');
    text(`${k}:description`, g, 'Description', v.summary, 'description', 'volunteer.description');
  }
}

function upwork(p, opts) {
  const out = new Out('upwork', p, opts);
  const s = siteSettings(p, 'upwork');
  out.add('headline', 'Profile', 'Title', headline(p, 'upwork'), { fill: 'headline', limitKey: 'headline' });
  out.add('about', 'Profile', 'Overview', out.reword(summary(p, 'upwork'), 'Overview'), { fill: 'about', limitKey: 'about' });
  addSkills(out, p, 'Profile', 'Skills');
  addWork(out, p, 'upwork');
  (s.otherExperiences || []).forEach((o, i) => {
    const g = `Other experience: ${o.subject}`;
    out.add(`other:${i}:subject`, g, 'Subject', o.subject, { fill: 'title', limitKey: 'other.subject' });
    out.add(`other:${i}:description`, g, 'Description', o.description, { fill: 'description' });
  });
  out.add('certificates', 'Certifications', 'Certifications', certLines(p, { verifyInText: false }));
  out.add('portfolio', 'Portfolio', 'Portfolio links (edit by hand)', (p.projects || []).map((pr) => `${pr.name}: ${pr.url || ''}`));
  out.add('education', 'Education', 'Education', education(p, out.site.id));
  out.add('languages', 'Languages', 'Languages', languages(p, 'upwork'));
  return out.result();
}

function indeed(p, opts) {
  const out = new Out('indeed', p, opts);
  out.add('headline', 'Profile', 'Headline', headline(p, 'indeed'), { fill: 'headline' });
  out.add('about', 'Profile', 'Summary', out.reword(summary(p, 'indeed'), 'Summary'), { fill: 'about', limitKey: 'about' });
  out.add('location', 'Profile', 'Location', location(p, 'indeed'), { fill: 'location' });
  addWork(out, p, 'indeed');
  addSkills(out, p, 'Skills', 'Skills');
  (p.certificates || []).forEach((c) => {
    const g = `Certification: ${c.name}`;
    out.add(`cert:${c.name}:name`, g, 'Title', c.name);
    out.add(`cert:${c.name}:description`, g, 'Description', [c.issuer, c['x-credentialId'] && `Credential ID ${c['x-credentialId']}`, c.url && `Verify: ${c.url}`].filter(Boolean).join('. '));
  });
  out.add('additionalInfo', 'Additional Info', 'Additional Info (bullets)', (p.projects || []).map((pr) => `Project: ${pr.name}. ${projectText(pr)}`));
  const links = [...(p.basics.profiles || []).map((x) => x.url), p.basics.url, ...(p.projects || []).map((x) => x.url)].filter(Boolean);
  out.add('links', 'Links', 'Links', [...new Set(links)]);
  out.add('education', 'Education', 'Education', education(p, out.site.id));
  out.add('languages', 'Languages', 'Languages', languages(p, 'indeed'));
  return out.result();
}

function seek(p, opts) {
  const out = new Out('seek', p, opts);
  out.add('about', 'Personal summary', 'Personal summary', out.reword(summary(p, 'seek'), 'Personal summary'), { fill: 'about', limitKey: 'about' });
  addWork(out, p, 'seek');
  (p.certificates || []).forEach((c) => {
    const g = `Licence/certification: ${c.name}`;
    out.add(`cert:${c.name}:name`, g, 'Name', c.name);
    out.add(`cert:${c.name}:issuer`, g, 'Issuing organisation', c.issuer);
    out.add(`cert:${c.name}:description`, g, 'Description', c.url ? `Verify: ${c.url}` : '', { fill: 'description' });
  });
  addSkills(out, p, 'Skills', 'Skills');
  out.add('education', 'Education', 'Education', education(p, out.site.id));
  out.add('languages', 'Languages', 'Languages (no proficiency field)', (p.languages || []).map((l) => l.language));
  return out.result();
}

function onlinejobs(p, opts) {
  const out = new Out('onlinejobs', p, opts);
  const parts = [out.reword(summary(p, 'onlinejobs'), 'Profile description')];
  // OnlineJobs.ph v2 profiles show the description first and most visitors read nothing else, so
  // the roles go in it too (site notes: format 'with-experience'): one line each,
  // "- Title at Company (2021 to present): what you did". With preferred roles set, the most
  // relevant role comes first; otherwise newest first.
  const dated = sortedWork(p).map((raw) => forSite(raw, 'onlinejobs')).filter(Boolean);
  const roles = rankBy(dated, (w) => roleScore(out, w));
  if (roles.length && fieldNote('onlinejobs', 'about').format === 'with-experience') {
    const years = (w) => `${String(w.startDate || '').slice(0, 4)} to ${w.endDate ? String(w.endDate).slice(0, 4) : 'present'}`;
    parts.push('EXPERIENCE\n' + roles.map((w) => `- ${w.position} at ${w.name} (${years(w)}): ${
      [w.firstLine, w.summary, ...rankedHighlights(out, w)].filter(Boolean).join(' ')}`).join('\n'));
  }
  if (p.projects?.length) {
    parts.push('PROJECTS\n' + p.projects.map((pr) => `- ${pr.name}: ${projectText(pr)}`).join('\n'));
  }
  if (p.certificates?.length) {
    parts.push('CERTIFICATIONS: ' + p.certificates.map((c) => `${c.name} (${fmtMonth(c.date)})`).join('; '));
  }
  if (p.education?.length) parts.push('EDUCATION\n' + education(p, 'onlinejobs').join('\n'));
  out.add('about', 'Profile description', 'Profile description', parts.filter(Boolean).join('\n\n'), { fill: 'about' });
  out.add('headline', 'Profile', 'Title', headline(p, 'onlinejobs'), { fill: 'headline' });
  addWork(out, p, 'onlinejobs');
  addSkills(out, p, 'Skills', 'Skills');
  const urls = out.fields.reduce((n, f) => n + findUrls(f.value).length, 0);
  if (urls) out.warn(`${urls} URL(s) in your text will show as "----------" to visitors without OnlineJobs Pro.`);
  return out.result();
}

const RENDERERS = { linkedin, upwork, indeed, seek, onlinejobs };

/**
 * The text one site's forms want. opts.rewrite(text, { site, field, roles }) -> text is the
 * seam for Pro rewording (the user's own AI); without it the user's words pass through as written.
 */
export function render(profile, siteId, opts = {}) {
  const fn = RENDERERS[siteId];
  if (!fn) throw new Error(`No renderer for site "${siteId}"`);
  return fn(profile, opts);
}

export function renderAll(profile, opts = {}) {
  return Object.fromEntries(Object.keys(RENDERERS).map((id) => [id, render(profile, id, opts)]));
}

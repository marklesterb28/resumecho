// Per-site renderers: master profile -> the text each site's form wants, within its limits.
// render(profile, siteId) -> { site, fields: Field[], warnings: string[], reminders: string[] }
//
// Field = { key, group, label, value, fill?, limit?, over? }
//   key    stable id used by the diff ("about", "work:cognizant:2021-10:description")
//   fill   which kind of form field this goes into (see FIELD_FINDERS); absent = copy only
//
// Site-adaptive tailoring (fit.js, site-notes.js): each site's text follows that site's notes
// (limits, bullet marks, place-only City) and leans toward the user's preferred roles. The free
// tier only picks, orders and trims the user's own words; `opts.rewrite` is the seam for Pro.

import { SITES } from './sites.js';
import { fieldNote } from './site-notes.js';
import { fitBullets, fitSentences, newWords, preferredRoles, profileWords, rankBy, relevance, roleTerms } from './fit.js';
import { forSite, siteSettings, skillNames, sortedWork, workKey } from './profile.js';
import { findUrls, fmtMonth, fmtRange, stripUrls } from './text.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

class Out {
  constructor(siteId, profile, opts = {}) {
    this.site = SITES[siteId];
    this.fields = [];
    this.warnings = [];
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
    if (added.length) this.warnings.push(`${field}: the rewrite added words that are not in your profile (${added.slice(0, 8).join(', ')}). Check them before you save.`);
    return out;
  }

  add(key, group, label, value, { fill, limitKey } = {}) {
    if (value === undefined || value === null || value === '') return;
    let text = Array.isArray(value) ? value.join('\n') : String(value);
    const limit = limitKey ? this.site.limits[limitKey] : undefined;
    if (limit?.noLinks && findUrls(text).length) {
      this.warnings.push(`${label}: ${this.site.name} rejects links here, so ${findUrls(text).length} link(s) were removed.`);
      text = stripUrls(text);
    }
    const field = { key, group, label, value: text };
    if (fill) field.fill = fill;
    // Free text over the limit loses whole sentences from the end; a one-line field is only flagged.
    if (limit?.max && text.length > limit.max && fieldNote(this.site.id, limitKey).format === 'paragraph') {
      const fit = fitSentences(text, limit.max);
      if (fit.fits && fit.dropped.length) {
        text = fit.text;
        field.value = text;
        this.warnings.push(`${label}: left out the last ${plural(fit.dropped.length, 'sentence')} to fit ${this.site.name}'s limit of ${limit.max} characters, starting "${fit.dropped[0].slice(0, 60)}".`);
      }
    }
    if (limit?.max) {
      field.limit = limit.max;
      if (text.length > limit.max) {
        field.over = text.length - limit.max;
        this.warnings.push(`${label}: ${text.length} characters, ${field.over} over ${this.site.name}'s limit of ${limit.max}${limit.verified ? '' : ' (limit not yet verified)'}. Shorten it in the master profile or set a ${this.site.id} override.`);
      }
    }
    this.fields.push(field);
  }

  result() {
    return { site: this.site.id, fields: this.fields, warnings: this.warnings, reminders: this.reminders };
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
function addSkills(out, p, group, label) {
  const note = fieldNote(out.site.id, 'skills');
  let names = rankBy(skillNames(p, out.site.id), (s) => out.score(s));
  if (note.maxItems && names.length > note.maxItems) {
    out.warnings.push(`Skills: ${names.length}, ${out.site.name} allows ${note.maxItems}. Left out the last ${names.length - note.maxItems}${out.roles.length ? ' (least related to your preferred roles)' : ''}.`);
    names = names.slice(0, note.maxItems);
  }
  out.add('skills', group, typeof label === 'function' ? label(names.length) : label, names);
}

/** A role's bullets, most relevant to the preferred roles first (reworded only by a Pro rewriter). */
function rankedHighlights(out, w) {
  return rankBy((w.highlights || []).map((h) => out.reword(h, `${w.position} | ${w.name}: bullet`)), (h) => out.score(h));
}

/** How well a whole role matches the preferred roles; the job title counts double. */
function roleScore(out, w) {
  return 2 * out.score(w.position) + out.score([w.summary, ...(w.highlights || [])].filter(Boolean).join('\n'));
}

function addWork(out, p, siteId, { limitKey = 'work.description' } = {}) {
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
    out.add(`${k}:dates`, group, 'Dates', fmtRange(w.startDate, w.endDate));
    // A lead line or two, then the bullets; over the limit, whole bullets go from the bottom.
    const fit = fitBullets({
      lead: [w.firstLine, out.reword(w.summary, `${group}: summary`)].filter(Boolean),
      bullets: rankedHighlights(out, w),
      mark,
      max,
    });
    if (fit.dropped.length) {
      out.warnings.push(`${group}: left out ${plural(fit.dropped.length, 'bullet')} ${out.roles.length ? 'least related to your preferred roles' : 'from the end'} to fit ${out.site.name}'s limit of ${max} characters: ${fit.dropped.map((d) => `"${d.slice(0, 50)}"`).join(', ')}.`);
    }
    out.add(`${k}:description`, group, 'Description', fit.text, { fill: 'description', limitKey });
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
  out.add('headline', 'Intro', 'Headline', headline(p, 'linkedin'), { fill: 'headline', limitKey: 'headline' });
  out.add('location', 'Intro', 'Location', location(p, 'linkedin'), { fill: 'location' });
  out.add('about', 'About', 'About', out.reword(summary(p, 'linkedin'), 'About'), { fill: 'about', limitKey: 'about' });
  addWork(out, p, 'linkedin');
  addSkills(out, p, 'Skills', (n) => `Skills (${n})`);
  (p.certificates || []).forEach((c) => {
    const g = `Certification: ${c.name}`;
    out.add(`cert:${c.name}:name`, g, 'Name', c.name);
    out.add(`cert:${c.name}:issuer`, g, 'Issuing organization', c.issuer);
    out.add(`cert:${c.name}:date`, g, 'Issue date', fmtMonth(c.date));
    out.add(`cert:${c.name}:id`, g, 'Credential ID', c['x-credentialId']);
    out.add(`cert:${c.name}:url`, g, 'Credential URL', c.url);
  });
  (p.projects || []).forEach((pr) => {
    const g = `Project: ${pr.name}`;
    out.add(`project:${pr.name}:name`, g, 'Project name', pr.name);
    out.add(`project:${pr.name}:description`, g, 'Description', projectText(pr), { fill: 'description', limitKey: 'project.description' });
  });
  out.add('education', 'Education', 'Education', education(p, out.site.id));
  out.add('languages', 'Languages', 'Languages', languages(p, 'linkedin'));
  return out.result();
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
  if (urls) out.warnings.push(`${urls} URL(s) in your text will show as "----------" to visitors without OnlineJobs Pro.`);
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

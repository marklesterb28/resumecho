// Resume text -> JSON Resume, by rules (no AI). BRIEF.md section 4.
//
// Finds sections by heading, roles by date ranges, bullets by markers and contact
// details by pattern. Every guess is marked: confidence[path] = 'low' means "check this".
// The result always goes to a review screen before it is saved.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE_RE = `(?:${MONTH_RE}\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4}-\\d{2}|\\d{4})`;
const END_RE = `(?:${DATE_RE}|present|current|now|today|ongoing)`;
export const RANGE_RE = new RegExp(`(${DATE_RE})\\s*(?:–|—|-|to|until)\\s*(${END_RE})`, 'i');
const BULLET_RE = /^\s*(?:[•●▪◦‣∙·*\-–—]|\d{1,2}[.)])\s+/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s,;·|]*)?/gi;

export const HEADINGS = {
  summary: ['summary', 'profile', 'professional summary', 'about', 'about me', 'objective', 'career objective', 'personal statement', 'career summary', 'overview'],
  work: ['experience', 'work experience', 'professional experience', 'employment', 'employment history', 'work history', 'career history', 'relevant experience', 'career'],
  education: ['education', 'education and training', 'academic background', 'qualifications'],
  skills: ['skills', 'technical skills', 'key skills', 'core skills', 'core competencies', 'competencies', 'areas of expertise', 'expertise', 'tools', 'technologies'],
  certificates: ['certifications', 'certificates', 'licenses', 'licences', 'licenses and certifications', 'licences and certifications', 'certifications and training'],
  projects: ['projects', 'personal projects', 'selected projects', 'portfolio'],
  languages: ['languages', 'language'],
  other: ['awards', 'honors', 'honours', 'achievements', 'volunteer', 'volunteering', 'interests', 'hobbies', 'references', 'publications', 'activities'],
};
const HEADING_INDEX = new Map(Object.entries(HEADINGS).flatMap(([k, list]) => list.map((h) => [h, k])));

/** Which section a line names, or null. */
export function headingOf(line) {
  const t = line.trim().replace(/[:：]$/, '').replace(/\s+/g, ' ').toLowerCase().replace(/&/g, 'and');
  if (!t || t.length > 40) return null;
  return HEADING_INDEX.get(t) || null;
}

/** "Oct 2021" -> "2021-10", "10/2021" -> "2021-10", "2021-10" -> same, "2021" -> "2021", present -> null */
export function normDate(s) {
  if (!s) return undefined;
  const t = s.trim().toLowerCase();
  if (/^(present|current|now|today|ongoing)$/.test(t)) return null;
  let m;
  if ((m = t.match(new RegExp(`^(${MONTH_RE})\\s+(\\d{4})$`)))) {
    const mon = MONTHS[m[1].replace('.', '').slice(0, m[1].startsWith('sept') ? 4 : 3)];
    return `${m[2]}-${String(mon).padStart(2, '0')}`;
  }
  if ((m = t.match(/^(\d{1,2})\/(\d{4})$/))) return `${m[2]}-${m[1].padStart(2, '0')}`;
  if (/^\d{4}(-\d{2})?$/.test(t)) return t;
  return undefined;
}

const isBullet = (l) => BULLET_RE.test(l);
const stripBullet = (l) => l.replace(BULLET_RE, '').trim();
const SEP_RE = /\s+[|·•–—]\s+|\s{3,}|\t+/;
const splitParts = (l) => l.split(SEP_RE).map((s) => s.trim()).filter(Boolean);
const looksLikeLocation = (s) => /\bremote\b|\bhybrid\b|on-?site|,\s*[A-Z]{2}\b|philippines|australia|new zealand|united states|usa|uk\b|manila|sydney|auckland|wellington|london|chicago|miami/i.test(s);

/** Contact details anywhere in the first lines. */
function contact(lines, profile, conf) {
  const head = lines.slice(0, 12).join('\n');
  const email = head.match(EMAIL_RE)?.[0];
  if (email) profile.basics.email = email;
  const phone = head.replace(EMAIL_RE, '').replace(URL_RE, '').match(PHONE_RE)?.[0]?.trim();
  if (phone && phone.replace(/\D/g, '').length >= 9) { profile.basics.phone = phone; conf['basics.phone'] = 'low'; }
  const urls = [...head.replace(EMAIL_RE, '').matchAll(URL_RE)].map((m) => m[0]).filter((u) => /\.[a-z]{2,}/i.test(u) && !/^\d/.test(u));
  for (const u of urls) {
    const url = /^https?:/i.test(u) ? u : `https://${u}`;
    if (/linkedin\.com\/in\//i.test(u)) profile.basics.profiles.push({ network: 'LinkedIn', username: u.split('/in/')[1].replace(/\/$/, ''), url });
    else if (/github\.com\//i.test(u)) profile.basics.profiles.push({ network: 'GitHub', username: u.split('github.com/')[1].replace(/\/$/, ''), url });
    else if (!profile.basics.url) profile.basics.url = url;
  }
}

function parseRoleHeader(text, role, conf, path) {
  // "Title at Company", "Title | Company | Location", "Company · contracted through X · remote".
  // Commas are not split on: titles like "Helpdesk Engineer, End User Engineering" use them.
  let parts = splitParts(text);
  if (parts.length === 1 && / at /i.test(parts[0])) parts = parts[0].split(/ at /i);
  const via = parts.filter((p, i) => i > 0 && /^(contracted|through|via|placed|client|on behalf)/i.test(p));
  parts = parts.filter((p) => !via.includes(p));
  // Location: the last place-like part, never the part that has to be the title or company.
  const first = role.position && role.name ? 0 : 1;
  const locs = parts.map((p, i) => i).filter((i) => i >= first && looksLikeLocation(parts[i]) && parts[i].split(/\s+/).length <= 4);
  if (locs.length) {
    // "Miami, FL | remote": every place-like part is part of the location.
    const places = locs.map((i) => parts[i]);
    parts = parts.filter((p, i) => !locs.includes(i));
    role.location = places.join(', ');
  }
  if (!role.position && parts[0]) role.position = parts.shift();
  if (!role.name && parts[0]) role.name = parts.shift() + (via.length ? ` (${via.join(', ')})` : '');
  if (parts.length) { role.location = [...parts, role.location].filter(Boolean).join(', '); conf[`${path}.location`] = 'low'; }
}

const SINGLE_DATE_RE = new RegExp(`^(.*?)(?:\\s{2,}|\\s[·|–—-]\\s|^)(${DATE_RE})\\s*$`, 'i');

function parseWork(lines, conf) {
  const work = [];
  let header = [];
  let role = null;
  const path = () => `work.${work.length - 1}`;
  // Many PDFs draw bullet points as graphics, so the text has no markers at all.
  // Then each sentence-starting line after a role's header is a bullet, and a line
  // that does not start a sentence continues the one before.
  const noMarkers = !lines.some((l) => isBullet(l));
  const endsSentence = (s) => /[.!?:;)]$/.test(s.trim());
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let range = line.match(RANGE_RE);
    let single = null;
    if (!range && !isBullet(line)) {
      // A role dated with one year or month only: "MSP Engineer   2025" or a line "2025".
      const m = line.match(SINGLE_DATE_RE);
      if (m && normDate(m[2]) && line.length < 120) single = m;
    }
    if ((range || single) && !isBullet(line)) {
      const start = range ? range[1] : single[2];
      role = { name: '', position: '', startDate: normDate(start), highlights: [] };
      const end = range ? normDate(range[2]) : normDate(single[2]);
      if (end) role.endDate = end;
      work.push(role);
      const all = [...line.matchAll(new RegExp(RANGE_RE.source, 'gi'))];
      if (all.length > 1) {
        conf[`${path()}.startDate`] = 'low';
        role._note = `More than one date range on one line (${all.map((x) => x[0]).join(', ')}); only the first was used. Split it into separate roles if needed.`;
      }
      const rest = (range ? line.replace(new RegExp(RANGE_RE.source, 'gi'), ' ') : single[1])
        .replace(/(\s*[·|,–—-]\s*)+$/, '').replace(/^(\s*[·|,–—-]\s*)+/, '').trim();
      const headerText = [...header, rest].filter(Boolean);
      header = [];
      // Header lines: the first is usually the title, a second one the company.
      for (const h of headerText) parseRoleHeader(h, role, conf, path());
      if (!normDate(start)) conf[`${path()}.startDate`] = 'low';
      continue;
    }
    if (isBullet(line)) {
      if (!role) { header = []; continue; }
      role.highlights.push(stripBullet(line));
      continue;
    }
    // Plain line
    if (noMarkers && role && role.name) {
      const hs = role.highlights;
      if (hs.length && !endsSentence(hs[hs.length - 1])) hs[hs.length - 1] += ` ${line}`;
      else if (!hs.length && /^promoted|^client:|^placed/i.test(line) && !role.summary) role.summary = line;
      else hs.push(line);
      // Flag only bullets that look like several merged into one.
      if (hs.length && hs[hs.length - 1].length > 300) conf[`${path()}.highlights`] = 'low';
      continue;
    }
    if (role && !role.highlights.length) {
      if (!role.name) { parseRoleHeader(line, role, conf, path()); continue; }
      role.summary = role.summary ? `${role.summary} ${line}` : line;
      continue;
    }
    if (role && role.highlights.length && line.length > 90) {
      // A long plain line after bullets is a wrapped bullet in many PDFs.
      role.highlights[role.highlights.length - 1] += ` ${line}`;
      continue;
    }
    header.push(line);
  }
  work.forEach((w, i) => {
    if (!w.name) { conf[`work.${i}.name`] = 'low'; }
    if (!w.position) { conf[`work.${i}.position`] = 'low'; }
    if (!w.highlights.length && !w.summary) conf[`work.${i}.highlights`] = 'low';
  });
  if (noMarkers && work.some((w) => w.highlights.length)) work._note = 'This file has no bullet characters (common in PDFs), so bullets were split where sentences end. Check that each bullet is whole.';
  return work;
}

function parseSkills(lines) {
  const skills = [];
  let loose = [];
  let prev = '';
  for (const raw of lines) {
    const line = stripBullet(raw.trim());
    if (!line) continue;
    // "Group: a, b" or a two-column layout "Group   a, b"
    const m = line.match(/^([^:]{2,40}):\s*(.+)$/) || line.match(/^(.{2,40}?)\s{3,}(.+)$/);
    if (m) skills.push({ name: m[1].trim(), keywords: splitList(m[2]) });
    else if (skills.length && !loose.length && prev.trim().length >= 60) {
      // Wrapped line of the previous group. If the line before did not end with a comma,
      // the wrap cut a keyword in two ("..., 99" + "WPM typing"): join the pieces.
      const last = skills[skills.length - 1].keywords;
      const more = splitList(line);
      if (last.length && more.length && !/[,;]\s*$/.test(prev)) last[last.length - 1] += ` ${more.shift()}`;
      last.push(...more);
    } else loose.push(...splitList(line));
    prev = raw;
  }
  if (loose.length) skills.push({ name: 'Skills', keywords: loose });
  return skills;
}

const splitList = (s) => s.split(/\s*[,;·|•]\s*/).map((x) => x.trim()).filter(Boolean);

const ISSUERS = [[/microsoft|azure|az-\d|ms-\d|sc-\d|md-\d/i, 'Microsoft'], [/comptia|a\+|network\+|security\+/i, 'CompTIA'], [/aws|amazon/i, 'Amazon Web Services'], [/google/i, 'Google'], [/cisco|ccna|ccnp/i, 'Cisco'], [/kaseya|datto/i, 'Kaseya'], [/itil|axelos|peoplecert/i, 'PeopleCert'], [/apple/i, 'Apple']];

function parseCerts(lines, conf) {
  return lines.map((l) => stripBullet(l.trim())).filter(Boolean).map((line, i) => {
    const url = line.match(URL_RE)?.find((u) => u.includes('/'));
    let text = url ? line.replace(url, '') : line;
    const year = text.match(/\b(19|20)\d{2}\b/)?.[0];
    const progress = /in progress|ongoing|studying/i.test(text);
    text = text.replace(/\b(19|20)\d{2}\b/, '').replace(/\bin progress\b/i, '').replace(/[·|,–—-]\s*$/g, '').replace(/\s*[·|]\s*$/, '').trim().replace(/[·|,]\s*$/, '').trim();
    const issuer = ISSUERS.find(([re]) => re.test(line))?.[1];
    const c = { name: text };
    if (issuer) c.issuer = issuer; else conf[`certificates.${i}.issuer`] = 'low';
    if (year) c.date = year;
    if (url) c.url = /^https?:/.test(url) ? url : `https://${url}`;
    if (progress) { c['x-inProgress'] = true; conf[`certificates.${i}.name`] = 'low'; }
    return c;
  });
}

function parseEducation(lines, conf) {
  const out = [];
  let cur = null;
  for (const raw of lines) {
    const line = stripBullet(raw.trim());
    if (!line) continue;
    const range = line.match(RANGE_RE);
    const isSchool = /universit|college|institute|school|polytechnic|academy|tafe/i.test(line);
    if (!cur || (isSchool && cur.institution)) {
      cur = { institution: '', area: '' };
      out.push(cur);
    }
    const text = range ? line.replace(range[0], '').trim() : line;
    const parts = splitParts(text.replace(/[·|,]\s*$/, ''));
    for (const p of parts) {
      if (/universit|college|institute|school|polytechnic|academy|tafe/i.test(p)) cur.institution = cur.institution || p.replace(/,\s*[^,]+$/, (m) => (looksLikeLocation(m) ? '' : m));
      else if (/bachelor|master|diploma|certificate|associate|b\.?s\.?c?|b\.?a\.?|m\.?s\.?c?|phd|doctor/i.test(p)) cur.studyType = p;
      else if (!cur.area) cur.area = p;
    }
    if (range) { cur.startDate = normDate(range[1]); const e = normDate(range[2]); if (e) cur.endDate = e; }
  }
  out.forEach((e, i) => { if (!e.institution) conf[`education.${i}.institution`] = 'low'; });
  return out;
}

function parseLanguages(lines) {
  return splitList(lines.map((l) => stripBullet(l)).join(', ')).map((s) => {
    const m = s.match(/^([^()–:-]+?)\s*[(:–-]\s*([^)]+)\)?$/);
    return m ? { language: m[1].trim(), fluency: m[2].trim().replace(/^\w/, (c) => c.toUpperCase()) } : { language: s, fluency: '' };
  });
}

/** For text without bullet markers: join wrapped lines into sentence-led items. */
function itemsWithoutMarkers(lines) {
  const items = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const last = items[items.length - 1];
    // A line continues the item before unless that item ended a sentence.
    if (last && !/[.!?;)]$/.test(last)) items[items.length - 1] += ` ${line}`;
    else items.push(line);
  }
  return items.map((t) => `• ${t}`);
}

function parseProjects(input) {
  const lines = input.some((l) => isBullet(l)) ? input : itemsWithoutMarkers(input);
  const out = [];
  const NAMED = /^([^:]{2,60}):\s*(.+)$/;
  const anyNamed = lines.some((l) => NAMED.test(stripBullet(l.trim())));
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const text = stripBullet(line);
    const m = text.match(NAMED);
    const url = text.match(URL_RE)?.find((u) => u.includes('.') && /[a-z]/i.test(u) && (u.includes('/') || u.startsWith('www')));
    if (!out.length && !m && anyNamed) continue; // intro sentence above a "Name: description" list
    if (m && (isBullet(line) || !out.length)) out.push({ name: m[1].replace(/\*\*/g, '').trim(), description: m[2].replace(url || '\u0000', '').trim(), ...(url ? { url: /^https?:/.test(url) ? url : `https://${url}` } : {}) });
    else if (out.length) {
      const prev = out[out.length - 1];
      if (url && !prev.url) prev.url = /^https?:/.test(url) ? url : `https://${url}`;
      prev.description += ` ${url && prev.url.endsWith(url) ? text.replace(url, '').trim() : text}`;
    }
    else out.push({ name: text.slice(0, 60), description: text });
  }
  return out;
}

/**
 * Parse resume lines. Returns { profile, confidence, notes, sections }.
 * profile is JSON Resume; confidence maps a field path to 'low' when it needs a look.
 */
export function parseResumeText(input) {
  const lines = (Array.isArray(input) ? input : String(input).split(/\r?\n/)).map((l) => l.replace(/ /g, ' ').replace(/\s+$/, ''));
  const conf = {};
  const notes = [];
  const profile = { basics: { name: '', label: '', email: '', summary: '', location: {}, profiles: [] }, work: [], skills: [], certificates: [], projects: [], education: [], languages: [] };

  // Split into sections by heading.
  const sections = { top: [] };
  let cur = 'top';
  const seen = [];
  for (const l of lines) {
    const h = headingOf(l);
    if (h) { cur = h; seen.push(h); sections[cur] = sections[cur] || []; continue; }
    sections[cur].push(l);
  }
  if (!seen.length) notes.push('No standard section headings (Experience, Education, Skills...) were found, so everything is a guess. Check each part.');

  // Top block: name, title, contact.
  contact(lines, profile, conf);
  const top = sections.top.map((l) => l.trim()).filter(Boolean);
  const isContact = (l) => EMAIL_RE.test(l) || (URL_RE.lastIndex = 0, /https?:|www\.|\.(com|net|org|io|dev|ph|nz|au)\b/i.test(l)) || PHONE_RE.test(l);
  const nameLine = top.find((l) => !isContact(l) && l.split(/\s+/).length <= 5 && /^[\p{L} .'-]+$/u.test(l));
  if (nameLine) profile.basics.name = nameLine; else conf['basics.name'] = 'low';
  const after = top.slice(top.indexOf(nameLine) + 1).filter((l) => !isContact(l));
  if (after[0] && after[0].length < 100) { profile.basics.label = after[0]; conf['basics.label'] = 'low'; }
  const locLine = top.find((l) => looksLikeLocation(l) && l.length < 80 && l !== nameLine);
  if (locLine) {
    const city = splitParts(locLine).find((p) => looksLikeLocation(p)) || locLine;
    profile.basics.location = { city: city.replace(/\s*\(.*\)$/, '').trim() };
    conf['basics.location'] = 'low';
  }
  if (!profile.basics.email) conf['basics.email'] = 'low';

  if (sections.summary) profile.basics.summary = sections.summary.map((l) => l.trim()).filter(Boolean).join(' ');
  else conf['basics.summary'] = 'low';
  if (sections.work) {
    profile.work = parseWork(sections.work, conf);
    if (profile.work._note) { notes.push(profile.work._note); delete profile.work._note; }
  }
  if (sections.skills) profile.skills = parseSkills(sections.skills);
  if (sections.certificates) profile.certificates = parseCerts(sections.certificates, conf);
  if (sections.education) profile.education = parseEducation(sections.education, conf);
  if (sections.languages) profile.languages = parseLanguages(sections.languages.filter((l) => l.trim()));
  if (sections.projects) profile.projects = parseProjects(sections.projects);
  if (sections.other) notes.push('Sections such as Awards or Interests were found but are not imported in this version.');

  for (const w of profile.work) if (w._note) { notes.push(`${w.position || 'A role'}: ${w._note}`); delete w._note; }
  if (!profile.work.length) notes.push('No roles with dates were found. Each role needs a date range such as "Oct 2021 – Present".');
  return { profile, confidence: conf, notes, sections: seen };
}

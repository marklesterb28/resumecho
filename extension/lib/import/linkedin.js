// LinkedIn data export (Settings > Data privacy > Get a copy of your data) -> JSON Resume.
// The export is a ZIP of CSV files; columns map field by field, so confidence is high.
import { readZip, readZipText } from './zip.js';
import { normDate } from './parse-text.js';

/** RFC 4180 CSV -> array of rows (arrays of strings). */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** CSV -> objects, finding the header row by a column it must have (some exports start with notes). */
export function csvObjects(text, mustHave) {
  if (!text) return [];
  const rows = parseCsv(text);
  const hi = rows.findIndex((r) => r.includes(mustHave));
  if (hi < 0) return [];
  const head = rows[hi];
  return rows.slice(hi + 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

const linkedInDate = (s) => normDate(s) ?? undefined; // "Oct 2021", "2021"

function descriptionToRole(desc) {
  const lines = String(desc || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bullets = lines.filter((l) => /^[•\-*▪]\s*/.test(l)).map((l) => l.replace(/^[•\-*▪]\s*/, ''));
  const plain = lines.filter((l) => !/^[•\-*▪]\s*/.test(l));
  return { summary: plain.join(' ') || undefined, highlights: bullets.length ? bullets : (plain.length > 1 ? plain : []) };
}

/** Map the export's CSV texts (by file name) to a profile. */
export function profileFromLinkedInCsv(files) {
  const conf = {};
  const notes = [];
  const prof = csvObjects(files['Profile.csv'], 'First Name')[0] || {};
  const email = csvObjects(files['Email Addresses.csv'], 'Email Address').find((e) => e.Primary === 'Yes')?.['Email Address'];
  const profile = {
    basics: {
      name: [prof['First Name'], prof['Last Name']].filter(Boolean).join(' '),
      label: prof.Headline || '',
      email: email || '',
      summary: prof.Summary || '',
      location: prof['Geo Location'] ? { city: prof['Geo Location'] } : {},
      profiles: [],
    },
    work: csvObjects(files['Positions.csv'], 'Company Name').map((p) => {
      const d = descriptionToRole(p.Description);
      const w = { name: p['Company Name'], position: p.Title, startDate: linkedInDate(p['Started On']), highlights: d.highlights };
      const end = linkedInDate(p['Finished On']); if (end) w.endDate = end;
      if (p.Location) w.location = p.Location;
      if (d.summary && d.highlights.length) w.summary = d.summary;
      else if (d.summary && !d.highlights.length) w.highlights = [d.summary];
      return w;
    }),
    skills: (() => { const k = csvObjects(files['Skills.csv'], 'Name').map((s) => s.Name).filter(Boolean); return k.length ? [{ name: 'Skills', keywords: k }] : []; })(),
    certificates: csvObjects(files['Certifications.csv'], 'Name').map((c) => ({
      name: c.Name, issuer: c.Authority, date: linkedInDate(c['Started On']),
      ...(c.Url ? { url: c.Url } : {}), ...(c['License Number'] ? { 'x-credentialId': c['License Number'] } : {}),
    })),
    education: csvObjects(files['Education.csv'], 'School Name').map((e) => ({
      institution: e['School Name'], area: e.Notes || '', ...(e['Degree Name'] ? { studyType: e['Degree Name'] } : {}),
      startDate: linkedInDate(e['Start Date']), ...(linkedInDate(e['End Date']) ? { endDate: linkedInDate(e['End Date']) } : {}),
    })),
    languages: csvObjects(files['Languages.csv'], 'Name').map((l) => ({ language: l.Name, fluency: (l.Proficiency || '').replace(/ proficiency$/i, '') })),
    projects: csvObjects(files['Projects.csv'], 'Title').map((p) => ({ name: p.Title, description: p.Description, ...(p.Url ? { url: p.Url } : {}), startDate: linkedInDate(p['Started On']) })),
  };
  if (!files['Profile.csv']) { notes.push('Profile.csv was not in the export, so name, headline and summary are empty.'); conf['basics.name'] = 'low'; }
  if (!files['Positions.csv']) notes.push('Positions.csv was not in the export: request the full archive, not only connections.');
  profile.education.forEach((e, i) => { if (!e.area) conf[`education.${i}.area`] = 'low'; });
  // LinkedIn descriptions are free text; roles without bullets deserve a look.
  profile.work.forEach((w, i) => { if (!w.highlights.length) conf[`work.${i}.highlights`] = 'low'; });
  return { profile, confidence: conf, notes, sections: ['linkedin-export'] };
}

const WANTED = ['Profile.csv', 'Email Addresses.csv', 'Positions.csv', 'Skills.csv', 'Certifications.csv', 'Education.csv', 'Languages.csv', 'Projects.csv'];

export async function linkedInZipToProfile(buffer) {
  const zip = readZip(buffer);
  const files = {};
  for (const name of zip.keys()) {
    const base = name.split('/').pop();
    if (WANTED.includes(base)) files[base] = await readZipText(zip, name);
  }
  if (!Object.keys(files).length) throw new Error('This ZIP has none of the LinkedIn export files (Profile.csv, Positions.csv...).');
  return profileFromLinkedInCsv(files);
}

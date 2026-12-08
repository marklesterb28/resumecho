// Plain theme: one column, real text, standard headings. ATS-safe (BRIEF §7): no tables,
// images, icon fonts or remote URLs. Same content as resumeElement() in ../resume.js.
// render(profile, options) -> html string (a <style> plus one <article class="rc-resume">).
import { fmtRange, fmtMonth } from '../text.js';
import { sortedWork } from '../profile.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tag = (name, cls, inner) => `<${name}${cls ? ` class="${cls}"` : ''}>${inner}</${name}>`;

const CSS = `
.rc-resume { font: 11pt/1.4 Arial, Helvetica, sans-serif; color: #000; background: #fff; max-width: 48rem; margin: 0 auto; padding: 1rem; }
.rc-resume h1 { font-size: 20pt; margin: 0 0 0.2em; }
.rc-resume h2 { font-size: 12pt; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #000; margin: 1.2em 0 0.4em; padding-bottom: 0.15em; }
.rc-resume h3 { font-size: 11pt; margin: 0.8em 0 0.1em; }
.rc-resume p { margin: 0.25em 0; }
.rc-resume .meta { color: #333; }
.rc-resume ul { margin: 0.25em 0; padding-left: 1.2em; }
.rc-resume li { margin: 0.1em 0; }
`;

export function render(p = {}) {
  const b = p.basics || {};
  const country = b.location?.countryCode === 'PH' ? 'Philippines' : b.location?.countryCode;
  const loc = [b.location?.city, country].filter(Boolean).join(', ');
  const contact = [b.email, b.phone, b.url, ...(b.profiles || []).map((x) => x.url), loc].filter(Boolean).join(' · ');
  const ul = (items) => tag('ul', '', items.map((x) => tag('li', '', x)).join(''));
  const section = (title, body) => tag('h2', '', title) + body;
  const out = [];

  if (b.name) out.push(tag('h1', '', esc(b.name)));
  if (b.label) out.push(tag('p', 'meta', esc(b.label)));
  if (contact) out.push(tag('p', 'meta', esc(contact)));
  if (b.summary) out.push(section('Summary', tag('p', '', esc(b.summary))));
  if (p.work?.length) {
    out.push(section('Experience', sortedWork(p).map((w) => [
      tag('h3', '', esc([w.position, w.name].filter(Boolean).join(', '))),
      tag('p', 'meta', esc([fmtRange(w.startDate, w.endDate), w.location].filter(Boolean).join(' · '))),
      w.summary && tag('p', '', esc(w.summary)),
      w.highlights?.length && ul(w.highlights.map(esc)),
    ].filter(Boolean).join('')).join('')));
  }
  if (p.projects?.length) {
    out.push(section('Projects', ul(p.projects.map((x) =>
      `${tag('strong', '', esc(`${x.name}: `))}${esc(x.description || '')}${x.url ? esc(` ${x.url}`) : ''}`))));
  }
  if (p.skills?.length) {
    out.push(section('Skills', p.skills.map((s) =>
      tag('p', '', `${tag('strong', '', esc(`${s.name}: `))}${esc((s.keywords || []).join(', '))}`)).join('')));
  }
  if (p.certificates?.length) {
    out.push(section('Certifications', ul(p.certificates.map((c) =>
      esc([c.name, c.issuer, fmtMonth(c.date)].filter(Boolean).join(', '))))));
  }
  if (p.education?.length) {
    out.push(section('Education', p.education.map((e) =>
      tag('p', '', esc([e.studyType, e.area, e.institution].filter(Boolean).join(', ')
        + (e.startDate ? ` (${e.startDate} – ${e.endDate || 'present'})` : '')))).join('')));
  }
  if (p.languages?.length) {
    out.push(section('Languages', tag('p', '', esc(p.languages.map((l) => (l.fluency ? `${l.language} (${l.fluency})` : l.language)).join(' · ')))));
  }

  return `<style>${CSS}</style>\n${tag('article', 'rc-resume', out.join('\n'))}`;
}

// Shared pieces for the compact, serif and terminal themes: one markup, three stylesheets.
// Same single-column, real-text, standard-heading structure as plain.js (BRIEF §7).
import { fmtRange, fmtMonth } from '../text.js';
import { sortedWork } from '../profile.js';
import { FONTS, PAGE_SIZES, checkAccent } from '../builder.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tag = (name, cls, inner) => `<${name}${cls ? ` class="${cls}"` : ''}>${inner}</${name}>`;

/** Resolve options against a theme's own defaults. Accent is darkened if it fails contrast. */
export function resolveStyle(options, defaults) {
  const o = options && typeof options === 'object' ? options : {};
  const font = Object.hasOwn(FONTS, o.font) ? o.font : defaults.font;
  const accent = typeof o.accent === 'string' ? checkAccent(o.accent).fallback : defaults.accent;
  const pageSize = PAGE_SIZES.includes(o.pageSize) ? o.pageSize : 'letter';
  return { stack: FONTS[font].stack, accent, pageSize };
}

/** Section bodies in the same order and wording as plain.js. */
export function buildBody(p = {}) {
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
  return out.join('\n');
}

/** <style> plus one <article class="rc-resume">. data-page lets the host pick @page for print. */
export function wrap(css, style, body) {
  return `<style>${css}</style>\n<article class="rc-resume" data-page="${style.pageSize}">\n${body}\n</article>`;
}

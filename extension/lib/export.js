// Markdown and plain-text export of the master profile (resume builder ticket 8).
// Pure: toMarkdown(profile, options) and toPlainText(profile, options) return a string. Callers pass
// applyTailoring(...) output to export a tailored version. Same sections, wording, section order and
// hidden list as the themes (options come from builder.js). No HTML, no timestamps, no added links.
import { fmtRange, fmtMonth } from './text.js';
import { sortedWork } from './profile.js';
import { normalizeOptions } from './builder.js';

const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Format-neutral model: { name, label, contact: string[], sections: [{ id, title, blocks }] }.
 *  A block is { head?, meta?, text?, bullets? } so Markdown and plain text only differ in dressing. */
function model(p = {}, options) {
  const b = p.basics || {};
  const country = b.location?.countryCode === 'PH' ? 'Philippines' : b.location?.countryCode;
  const loc = [b.location?.city, country].filter(Boolean).join(', ');
  const contact = [b.email, b.phone, b.url, ...(b.profiles || []).map((x) => x.url), loc].map(one).filter(Boolean);
  const list = (a) => (Array.isArray(a) ? a : []);
  const body = {
    summary: () => (one(b.summary) ? [{ text: one(b.summary) }] : []),
    work: () => sortedWork(p).map((w) => ({
      head: one([w.position, w.name].filter(Boolean).join(', ')),
      meta: one([fmtRange(w.startDate, w.endDate), w.location].filter(Boolean).join(' · ')),
      text: one(w.summary),
      bullets: list(w.highlights).map(one).filter(Boolean),
    })),
    projects: () => list(p.projects).map((x) => ({ text: one(`${x.name ? `${x.name}: ` : ''}${x.description || ''}${x.url ? ` ${x.url}` : ''}`) })),
    skills: () => list(p.skills).map((s) => ({ text: one(`${s.name}: ${list(s.keywords).join(', ')}`) })),
    certificates: () => list(p.certificates).map((c) => ({ text: one([c.name, c.issuer, fmtMonth(c.date)].filter(Boolean).join(', ')) })),
    education: () => list(p.education).map((e) => ({
      text: one([e.studyType, e.area, e.institution].filter(Boolean).join(', ')
        + (e.startDate ? ` (${e.startDate} – ${e.endDate || 'present'})` : '')),
    })),
    languages: () => (list(p.languages).length
      ? [{ text: one(p.languages.map((l) => (l.fluency ? `${l.language} (${l.fluency})` : l.language)).join(' · ')) }]
      : []),
  };
  const titles = { summary: 'Summary', work: 'Experience', projects: 'Projects', skills: 'Skills', certificates: 'Certifications', education: 'Education', languages: 'Languages' };
  const { sections: { order, hidden } } = normalizeOptions(options);
  const sections = order.filter((id) => !hidden.includes(id))
    .map((id) => ({ id, title: titles[id], blocks: body[id]().filter((k) => k.head || k.meta || k.text || k.bullets?.length) }))
    .filter((s) => s.blocks.length);
  return { name: one(b.name), label: one(b.label), contact, sections };
}

// Backslash-escape what Markdown would act on; field text is already one line, so only line-start
// list markers need handling. URLs are escaped too, which renders as the same text.
const mdEsc = (s) => s.replace(/[\\`*_{}[\]<>#|~]/g, '\\$&').replace(/^([+-])(?=\s)/, '\\$1').replace(/^(\d+)([.)])/, '$1\\$2');

export function toMarkdown(profile, options) {
  const m = model(profile, options);
  const out = [];
  if (m.name) out.push(`# ${mdEsc(m.name)}`);
  if (m.label) out.push(mdEsc(m.label));
  if (m.contact.length) out.push(m.contact.map(mdEsc).join(' · '));
  for (const s of m.sections) {
    out.push(`## ${s.title}`);
    for (const k of s.blocks) {
      const parts = [];
      if (k.head) parts.push(`### ${mdEsc(k.head)}`);
      if (k.meta) parts.push(mdEsc(k.meta));
      if (k.text) parts.push(mdEsc(k.text));
      if (k.bullets?.length) parts.push(k.bullets.map((x) => `- ${mdEsc(x)}`).join('\n'));
      out.push(parts.join('\n\n'));
    }
  }
  return out.length ? `${out.join('\n\n')}\n` : '';
}

// ATS-friendly text: ASCII punctuation in place of dashes, dots and curly quotes. Accents stay.
const asciiPunct = (s) => s.replace(/[–—]/g, '-').replace(/[·•]/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...');

export function toPlainText(profile, options) {
  const m = model(profile, options);
  const out = [];
  if (m.name) out.push(m.name.toUpperCase());
  if (m.label) out.push(m.label);
  if (m.contact.length) out.push(m.contact.join(' | '));
  const head = out.splice(0).join('\n');
  const blocks = head ? [head] : [];
  for (const s of m.sections) {
    const lines = [s.title.toUpperCase()];
    s.blocks.forEach((k, i) => {
      if (i && (s.id === 'work')) lines.push('');
      if (k.head) lines.push(k.head);
      if (k.meta) lines.push(k.meta);
      if (k.text) lines.push(k.text);
      for (const x of k.bullets || []) lines.push(`- ${x}`);
    });
    blocks.push(lines.join('\n'));
  }
  return blocks.length ? `${asciiPunct(blocks.join('\n\n'))}\n` : '';
}

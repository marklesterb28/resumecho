// Plain, ATS-safe resume template: one column, real text, standard headings.
// Returns a DOM element; printing it gives the PDF (browser "Save as PDF").
import { fmtRange, fmtMonth } from './text.js';
import { sortedWork } from './profile.js';

export function resumeElement(p, h) {
  const b = p.basics || {};
  const loc = [b.location?.city, b.location?.countryCode === 'PH' ? 'Philippines' : b.location?.countryCode].filter(Boolean).join(', ');
  const contact = [b.email, b.phone, b.url, ...(b.profiles || []).map((x) => x.url), loc].filter(Boolean).join(' · ');
  return h('article', { class: 'resume' },
    h('h1', {}, b.name),
    b.label && h('p', { class: 'meta' }, b.label),
    h('p', { class: 'meta' }, contact),
    b.summary && [h('h2', {}, 'Summary'), h('p', {}, b.summary)],
    p.work?.length && [h('h2', {}, 'Experience'), sortedWork(p).map((w) => [
      h('h3', {}, `${w.position}, ${w.name}`),
      h('p', { class: 'meta' }, [fmtRange(w.startDate, w.endDate), w.location].filter(Boolean).join(' · ')),
      w.summary && h('p', {}, w.summary),
      w.highlights?.length && h('ul', {}, w.highlights.map((x) => h('li', {}, x))),
    ])],
    p.projects?.length && [h('h2', {}, 'Projects'), h('ul', {}, p.projects.map((x) => h('li', {}, h('strong', {}, x.name + ': '), x.description, x.url ? ` ${x.url}` : '')))],
    p.skills?.length && [h('h2', {}, 'Skills'), p.skills.map((s) => h('p', {}, h('strong', {}, s.name + ': '), (s.keywords || []).join(', ')))],
    p.certificates?.length && [h('h2', {}, 'Certifications'), h('ul', {}, p.certificates.map((c) => h('li', {}, `${c.name}, ${c.issuer}, ${fmtMonth(c.date)}`)))],
    p.education?.length && [h('h2', {}, 'Education'), p.education.map((e) => h('p', {}, [e.studyType, e.area, e.institution].filter(Boolean).join(', '), e.startDate ? ` (${e.startDate} – ${e.endDate || 'present'})` : ''))],
    p.languages?.length && [h('h2', {}, 'Languages'), h('p', {}, p.languages.map((l) => `${l.language} (${l.fluency})`).join(' · '))],
  );
}

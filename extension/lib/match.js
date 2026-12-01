// Job-ad match without AI: find known skills in a pasted job ad, weigh them by where
// they appear, and check the master profile for evidence of each.
//
// What this can and cannot do (BRIEF.md section 5): it finds words and synonyms, not
// meaning. It says what is missing and where it could go; the user writes the sentence.

import { SKILLS } from '../data/skills.js';
import { stem, tokens } from './text.js';

// ---- phrase index -------------------------------------------------------------

function buildIndex(skills) {
  const index = new Map();
  let maxLen = 1;
  const byId = new Map(skills.map((s) => [s.id, s]));
  for (const s of skills) {
    for (const phrase of [s.label, ...s.alt]) {
      const key = tokens(phrase).map(stem);
      if (!key.length) continue;
      maxLen = Math.max(maxLen, key.length);
      index.set(key.join(' '), s.id);
    }
  }
  return { index, maxLen, byId };
}

const DEFAULT_INDEX = buildIndex(SKILLS);

/** Skill ids found in a piece of text, longest phrase first, no overlaps. */
export function findSkills(text, idx = DEFAULT_INDEX) {
  const toks = tokens(text).map(stem);
  const found = [];
  for (let i = 0; i < toks.length;) {
    let hit = null;
    for (let n = Math.min(idx.maxLen, toks.length - i); n >= 1; n--) {
      const id = idx.index.get(toks.slice(i, i + n).join(' '));
      if (id) { hit = { id, n }; break; }
    }
    // Names that are also ordinary words ("Swift", "Chef") count only when written with capitals.
    if (hit && idx.byId.get(hit.id)?.caseOnly && !caseHit(text, idx.byId.get(hit.id))) hit = null;
    if (hit) { found.push(hit.id); i += hit.n; } else i++;
  }
  return found;
}

const caseHits = new Map();
function caseHit(text, skill) {
  if (!caseHits.has(skill.id)) {
    const names = [skill.label, ...skill.alt].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    caseHits.set(skill.id, new RegExp(`(?<![A-Za-z0-9])(?:${names.join('|')})(?![A-Za-z0-9])`));
  }
  return caseHits.get(skill.id).test(text);
}

// ---- job ad analysis --------------------------------------------------------

const SECTION_PATTERNS = [
  ['nice', /nice to have|bonus|preferred|desirable|advantage|a plus|good to have/i],
  ['required', /requirement|qualification|must have|you have|you'll have|you will have|about you|what you bring|skills|experience/i],
  ['duties', /responsibilit|what you('ll| will) do|duties|the role|day to day|key tasks/i],
];
export const SECTION_WEIGHT = { title: 3, required: 3, duties: 2, other: 1.5, nice: 1 };

function headingSection(line) {
  if (/^\s*[*\-•·]\s/.test(line)) return null; // bullet points are content, not headings
  const t = line.trim().replace(/^#+\s*/, '');
  if (!t || t.length > 60) return null;
  const shortTitle = /^[A-Z][^.!?]*$/.test(t) && t.split(/\s+/).length <= 6;
  if (!(t.endsWith(':') || shortTitle)) return null;
  for (const [name, re] of SECTION_PATTERNS) if (re.test(t)) return name;
  return null;
}

/** Each line of a job ad with the section it sits in: [{ line, section }], section one of title/required/duties/nice/other. */
export function adLines(adText) {
  const lines = String(adText || '').split(/\r?\n/);
  const titleIdx = lines.findIndex((l) => l.trim());
  let section = 'other';
  return lines.map((line, i) => {
    if (i === titleIdx) return { line, section: 'title' };
    const h = headingSection(line);
    if (h) section = h;
    return { line, section, heading: Boolean(h) };
  });
}

const NOT_SKILLS =new Set(['we', 'you', 'our', 'the', 'and', 'or', 'it', 'us', 'usa', 'uk', 'au', 'nz', 'ph', 'eu', 'am', 'pm', 'est', 'pst', 'cst', 'utc', 'aest', 'nzst', 'ceo', 'cv', 'faq', 'job', 'role', 'pto', 'hr', 'ok', 'id', 'eod', 'asap', 'msp', 'mssp', 'smb']);

/** Analyse a pasted job ad. Returns { title, terms: [{ id, label, weight, count, sections }], unknown: [...] }. */
export function analyzeAd(adText, idx = DEFAULT_INDEX) {
  const lines = String(adText || '').split(/\r?\n/);
  const titleIdx = lines.findIndex((l) => l.trim());
  const title = titleIdx >= 0 ? lines[titleIdx].trim() : '';
  const terms = new Map();
  const unknown = new Map();
  let section = 'other';
  lines.forEach((line, i) => {
    const h = i === titleIdx ? null : headingSection(line);
    if (h) section = h;
    const where = i === titleIdx ? 'title' : section;
    for (const id of findSkills(line, idx)) {
      const t = terms.get(id) || { id, label: idx.byId.get(id).label, weight: 0, count: 0, sections: new Set() };
      t.count++;
      if (t.count <= 3) t.weight += SECTION_WEIGHT[where];
      t.sections.add(where);
      terms.set(id, t);
    }
    // Acronyms and codes we do not know yet, e.g. "SCCM", "MD-102": shown so the user can judge them.
    for (const m of line.matchAll(/\b([A-Z][A-Z0-9]{1,5}(?:-\d{2,4})?|[A-Za-z]{2,4}-\d{2,4})\b/g)) {
      const raw = m[1];
      if (NOT_SKILLS.has(raw.toLowerCase())) continue;
      if (findSkills(raw, idx).length) continue;
      unknown.set(raw, (unknown.get(raw) || 0) + 1);
    }
  });
  const list = [...terms.values()]
    .map((t) => ({ ...t, sections: [...t.sections], weight: Math.round(t.weight * 10) / 10 }))
    .sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label));
  return { title, terms: list, unknown: [...unknown.entries()].map(([term, count]) => ({ term, count })) };
}

// ---- profile side -------------------------------------------------------------

/** Where each skill shows up in the profile: { id: [{ kind: 'evidence'|'listed', where, text }] } */
export function profileSkills(profile, idx = DEFAULT_INDEX) {
  const hits = new Map();
  const add = (kind, where, text) => {
    for (const id of new Set(findSkills(text, idx))) {
      if (!hits.has(id)) hits.set(id, []);
      hits.get(id).push({ kind, where, text });
    }
  };
  add('evidence', 'Summary', profile.basics?.summary || '');
  (profile.work || []).forEach((w, wi) => {
    add('evidence', `${w.position} | ${w.name}: title`, w.position || '');
    if (w.summary) add('evidence', `${w.position} | ${w.name}`, w.summary);
    (w.highlights || []).forEach((h, hi) => add('evidence', `${w.position} | ${w.name}, bullet ${hi + 1}`, h));
  });
  (profile.projects || []).forEach((p) => add('evidence', `Project: ${p.name}`, p.description || ''));
  (profile.skills || []).forEach((s) => add('listed', `Skills: ${s.name}`, [s.name, ...(s.keywords || [])].join(', ')));
  (profile.certificates || []).forEach((c) => add('listed', 'Certifications', c.name));
  return hits;
}

const STATUS_SCORE = { evidence: 1, listed: 0.6, related: 0.25, missing: 0 };

/**
 * Compare a job ad with the profile.
 * Returns { score, terms: [{ ...term, status, where, suggestion }], unknown, title }.
 */
export function matchProfile(profile, analysis, idx = DEFAULT_INDEX) {
  const have = profileSkills(profile, idx);
  let got = 0, total = 0;
  const terms = analysis.terms.map((t) => {
    const hits = have.get(t.id) || [];
    const evidence = hits.filter((h) => h.kind === 'evidence');
    const listed = hits.filter((h) => h.kind === 'listed');
    let status = evidence.length ? 'evidence' : listed.length ? 'listed' : 'missing';
    let suggestion = '';
    if (status === 'listed') {
      suggestion = `Only in your skills list. If it is true, show it in a bullet where you used ${t.label}.`;
    }
    if (status === 'missing') {
      const rel = (idx.byId.get(t.id).related || [])
        .flatMap((r) => (have.get(r) || []).filter((h) => h.kind === 'evidence').map((h) => ({ ...h, via: idx.byId.get(r).label })));
      if (rel.length) {
        status = 'related';
        suggestion = `Not mentioned. Closest place: "${rel[0].where}" (mentions ${rel[0].via}). Add ${t.label} there only if you have used it.`;
      } else {
        suggestion = `Not in your profile. If you have this skill, add it to a bullet that shows it; if not, leave it out.`;
      }
    }
    got += t.weight * STATUS_SCORE[status];
    total += t.weight;
    return { ...t, status, where: (evidence.length ? evidence : listed).map((h) => h.where), suggestion };
  });
  return { title: analysis.title, score: total ? Math.round((100 * got) / total) : 0, terms, unknown: analysis.unknown };
}

/** Convenience: analyse and match in one call. */
export function matchAd(profile, adText) {
  return matchProfile(profile, analyzeAd(adText));
}

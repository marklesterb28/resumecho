// Site-adaptive tailoring, free tier (BRIEF §9): pick, order and trim what the user wrote so
// it fits one site and points at their preferred roles. Rules only, no AI.
//
// What this never does: add a word, swap a word, or cut inside a sentence or bullet. Text is
// only reordered, or left out whole, and every left-out piece is reported.
//
// Pro seam: renderers accept an optional `rewrite(text, { site, field, roles })` hook (the
// user's own AI, later). The free tier passes text through unchanged. Whatever a rewrite
// returns is checked with newWords() against the profile, and new words are reported.

import { findSkills } from './match.js';
import { normalize, stem, tokens } from './text.js';

export const MAX_PREFERRED_ROLES = 3;

// Words that say nothing about a role.
const FILLER = new Set(['a', 'an', 'and', 'or', 'of', 'the', 'for', 'in', 'on', 'at', 'to', 'with', 'by', '&',
  'i', 'ii', 'iii', 'senior', 'junior', 'jr', 'sr', 'lead', 'head', 'remote', 'level', 'entry', 'mid']);

/** The user's preferred roles (up to 3): [{ title, keywords: [] }]. Plain strings are read as titles. */
export function preferredRoles(profile) {
  const raw = profile?.['x-resumecho']?.preferredRoles;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => (typeof r === 'string' ? { title: r } : r || {}))
    .map((r) => ({
      title: String(r.title || '').trim(),
      keywords: (Array.isArray(r.keywords) ? r.keywords : []).map((k) => String(k).trim()).filter(Boolean),
    }))
    .filter((r) => r.title)
    .slice(0, MAX_PREFERRED_ROLES);
}

/** Single words for overlap: tokens split further at hyphens, dots and slashes, stemmed. */
function words(text) {
  return tokens(text).flatMap((t) => t.split(/[-./]+/)).filter(Boolean).map(stem);
}

function phrase(text) {
  return tokens(text).map(stem).join(' ');
}

/** What the preferred roles are looking for: title words, the user's own keywords, known skills. */
export function roleTerms(roles) {
  const titleWords = new Set();
  const keywords = new Set();
  const skills = new Set();
  for (const r of roles || []) {
    for (const w of words(r.title)) if (!FILLER.has(w)) titleWords.add(w);
    for (const k of r.keywords || []) {
      const p = phrase(k);
      if (p) keywords.add(p);
    }
    for (const id of findSkills([r.title, ...(r.keywords || [])].join('\n'))) skills.add(id);
  }
  return { titleWords, keywords, skills, empty: !titleWords.size && !keywords.size && !skills.size };
}

/**
 * How well a piece of the user's text matches the preferred roles. 0 = not at all.
 * Own keyword 3 points, a known skill 2, a title word 1.
 */
export function relevance(text, terms) {
  if (!terms || terms.empty || !text) return 0;
  let score = 0;
  const flat = ` ${phrase(text)} `;
  for (const k of terms.keywords) if (flat.includes(` ${k} `)) score += 3;
  for (const id of new Set(findSkills(text))) if (terms.skills.has(id)) score += 2;
  const ws = new Set(words(text));
  for (const w of terms.titleWords) if (ws.has(w)) score += 1;
  return score;
}

/** Highest score first; ties keep their original order, so no roles means no change. */
export function rankBy(items, score) {
  return items
    .map((item, i) => ({ item, i, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}

/**
 * A lead (lines kept as they are) plus bullets, already in priority order, fitted to `max`
 * characters by leaving out whole bullets from the end. Returns { text, dropped, fits }.
 */
export function fitBullets({ lead = [], bullets = [], mark = '• ', max }) {
  const build = (bs) => [...lead, ...bs.map((b) => mark + b)].join('\n');
  let kept = [...bullets];
  // At least one bullet stays: a bullet too long on its own is kept whole and flagged, never cut.
  if (max) while (kept.length > 1 && build(kept).length > max) kept.pop();
  const text = build(kept);
  return { text, dropped: bullets.slice(kept.length), fits: !max || text.length <= max };
}

/** Free text fitted to `max` by leaving out whole sentences from the end. Returns { text, dropped, fits }. */
export function fitSentences(text, max) {
  const s = String(text || '');
  if (!max || s.length <= max) return { text: s, dropped: [], fits: true };
  const cuts = [...s.matchAll(/(?<=[.!?])\s+(?=[A-Z0-9])/g)].map((m) => m.index);
  const cut = cuts.filter((c) => c <= max).pop();
  if (cut === undefined) return { text: s, dropped: [], fits: false };
  const rest = s.slice(cut).trim();
  return {
    text: s.slice(0, cut),
    dropped: rest.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).filter(Boolean),
    fits: true,
  };
}

/** Every word the user wrote in the profile (preferred roles left out: those are wishes, not claims). */
export function profileWords(profile) {
  const { ['x-resumecho']: xr, ...rest } = profile || {};
  const { preferredRoles: _roles, ...xrRest } = xr || {};
  return new Set(tokens(normalize(JSON.stringify({ ...rest, 'x-resumecho': xrRest }))));
}

/** Words in `text` that appear nowhere in the profile, in order, once each. */
export function newWords(text, profile, known = profileWords(profile)) {
  return [...new Set(tokens(text).filter((t) => !known.has(t)))];
}

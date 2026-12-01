// Tailoring a resume to one job ad, rules only.
//
// A tailored version stores only its differences from the master profile, so later
// edits to the master still flow into every tailored version:
//   { jobTitle, adText, createdAt, order: { workKey: [highlightIndex...] }, hidden: { workKey: [i...] },
//     hiddenWork: [workKey...], skillsFirst: [skill...], summary?: string, rewrites: { "workKey#i": text } }
//
// The app suggests; the user decides. Nothing here invents a claim.

import { findSkills } from './match.js';
import { workKey } from './profile.js';

function weightOf(text, weights) {
  return findSkills(text).reduce((sum, id) => sum + (weights.get(id) || 0), 0);
}

/** Suggestions for a match result: bullet order per role, roles with no match, skills to list first. */
export function suggestTailoring(profile, match) {
  const weights = new Map(match.terms.map((t) => [t.id, t.weight]));
  const order = {};
  const notes = [];
  const quietRoles = [];
  for (const w of profile.work || []) {
    const k = workKey(w);
    const scored = (w.highlights || []).map((h, i) => ({ i, s: weightOf(h, weights) }));
    const sorted = [...scored].sort((a, b) => b.s - a.s || a.i - b.i);
    if (sorted.some((x, pos) => x.i !== pos)) {
      order[k] = sorted.map((x) => x.i);
      notes.push(`${w.position} | ${w.name}: move bullet ${sorted[0].i + 1} to the top (it matches the most ad keywords).`);
    }
    const roleScore = weightOf([w.position, w.summary || '', ...(w.highlights || [])].join('\n'), weights);
    if (roleScore === 0) quietRoles.push(k);
  }
  if (quietRoles.length) {
    notes.push(`${quietRoles.length} role(s) match nothing in this ad. If the resume runs long, shorten or hide them first.`);
  }
  const skillsFirst = match.terms.filter((t) => t.status === 'evidence' || t.status === 'listed').map((t) => t.label);
  if (skillsFirst.length) notes.push(`List these skills first: ${skillsFirst.slice(0, 8).join(', ')}.`);
  for (const t of match.terms.filter((x) => x.status === 'missing' || x.status === 'related').slice(0, 5)) {
    notes.push(`${t.label}: ${t.suggestion}`);
  }
  return { order, quietRoles, skillsFirst, notes };
}

/** Build the tailored profile from the master profile plus a tailored version's differences. */
export function applyTailoring(profile, version) {
  const p = structuredClone(profile);
  if (version.summary) p.basics.summary = version.summary;
  p.work = (p.work || [])
    .filter((w) => !(version.hiddenWork || []).includes(workKey(w)))
    .map((w) => {
      const k = workKey(w);
      let hs = (w.highlights || []).map((text, i) => ({ text: version.rewrites?.[`${k}#${i}`] ?? text, i }));
      const ord = version.order?.[k];
      if (ord) hs = ord.map((i) => hs[i]).filter(Boolean).concat(hs.filter((h) => !ord.includes(h.i)));
      const hide = version.hidden?.[k] || [];
      return { ...w, highlights: hs.filter((h) => !hide.includes(h.i)).map((h) => h.text) };
    });
  if (version.skillsFirst?.length) {
    const first = version.skillsFirst.map((s) => s.toLowerCase());
    p.skills = (p.skills || []).map((s) => ({
      ...s,
      keywords: [...(s.keywords || [])].sort((a, b) => rank(a) - rank(b)),
    }));
    function rank(k) { const i = first.findIndex((f) => k.toLowerCase().includes(f) || f.includes(k.toLowerCase())); return i < 0 ? 999 : i; }
  }
  return p;
}

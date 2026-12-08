// Fix a missing-data gap in place (ticket 07 feedback, items 8 and 15). Pure: no DOM, no storage.
// gapFix(profile, gap) says which master-profile value the gap is about, what to show the user,
// and how to write the answer. A suggestion is only ever a starting value the user must confirm;
// nothing is written until apply() is called from the Confirm button.
import { workKey, siteSettings } from './profile.js';

const LEVELS = ['Elementary', 'Limited working', 'Professional working', 'Full professional', 'Native or bilingual'];
const EMPLOYMENT = ['Full-time', 'Part-time', 'Self-employed', 'Freelance', 'Contract', 'Internship', 'Apprenticeship', 'Seasonal'];
const LOCATION = ['On-site', 'Hybrid', 'Remote'];

// Plain words people use for how well they speak, mapped to LinkedIn's five levels.
const FLUENCY_HINTS = [
  [/native|bilingual|mother/i, 'Native or bilingual'],
  [/fluent|full|advanced|c1|c2/i, 'Full professional'],
  [/professional|business|upper/i, 'Professional working'],
  [/conversation|intermediate|b1|b2|working|limited/i, 'Limited working'],
  [/basic|beginner|elementary|a1|a2/i, 'Elementary'],
];

const fieldOf = (gap) => gap.key.slice(gap.entry.length + 1);

/**
 * { title, why, input: 'month'|'text'|'select', options?, suggestion?, suggestionWhy?, apply(value) } or null
 * when the profile form is the only place to change this gap.
 */
export function gapFix(profile, gap) {
  const field = fieldOf(gap);
  const entry = gap.entry;
  const named = (list, prefix, pick) => (list || []).find((x) => `${prefix}:${pick(x)}` === entry);

  if (entry.startsWith('work:')) {
    const w = (profile.work || []).find((x) => workKey(x) === entry);
    if (!w) return null;
    if (field === 'start') {
      return { title: 'Start date', why: 'LinkedIn will not save a role without a start date. Resumecho cannot guess one, so enter it.', input: 'month', apply: (v) => { w.startDate = v; } };
    }
    if (field === 'employmentType') {
      return { title: 'Employment type', why: 'LinkedIn asks for this on every role. It is optional: leave it empty to skip it.', input: 'select', options: EMPLOYMENT,
        suggestion: 'Full-time', suggestionWhy: 'Most listed roles are full-time. Change it if this one was not.', apply: (v) => { w['x-employmentType'] = v; } };
    }
    if (field === 'locationType') {
      return { title: 'Location type', why: 'LinkedIn asks whether the role was on-site, hybrid or remote. It is optional.', input: 'select', options: LOCATION,
        suggestion: 'On-site', suggestionWhy: 'The most common answer. Change it if this role was hybrid or remote.', apply: (v) => { w['x-locationType'] = v; } };
    }
    return null;
  }
  if (entry.startsWith('cert:')) {
    const c = named(profile.certificates, 'cert', (x) => x.name);
    if (!c) return null;
    if (field === 'issuer') return { title: 'Issuing organization', why: 'LinkedIn requires who issued the certificate (for example the school or company that awarded it).', input: 'text', apply: (v) => { c.issuer = v; } };
    if (field === 'issued') return { title: 'Issue date', why: 'Optional. When the certificate was awarded. A month and year is enough.', input: 'month', apply: (v) => { c.date = v; } };
    return null;
  }
  if (entry.startsWith('lang:')) {
    const names = siteSettings(profile, 'linkedin').languageNames || {};
    const l = (profile.languages || []).find((x) => entry === `lang:${names[x.language] || x.language}`);
    if (!l || field !== 'proficiency') return null;
    const hint = FLUENCY_HINTS.find(([re]) => re.test(l.fluency || ''));
    return { title: 'Proficiency level', why: `LinkedIn only accepts its own five levels. Yours says "${l.fluency || 'nothing'}".`, input: 'select', options: LEVELS,
      suggestion: hint?.[1], suggestionWhy: hint ? `"${l.fluency}" is closest to ${hint[1]}.` : undefined, apply: (v) => { l.fluency = v; } };
  }
  if (entry.startsWith('test:')) {
    const t = named(profile['x-testScores'], 'test', (x) => x.name);
    if (t && field === 'score') return { title: 'Score', why: 'LinkedIn requires the score you got.', input: 'text', apply: (v) => { t.score = v; } };
  }
  return null;
}

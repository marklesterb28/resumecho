// Resume linter: flags common bad practice, says why it matters and what to do instead.
// Each rule: { id, severity: 'error'|'warn'|'info', title, why, fix, check(profile) -> [{ where, text, detail? }] }
// Rules are data plus small functions, and every rule has good/bad examples in test/lint.test.js.

import { sentences } from './text.js';

export const WEAK_STARTS = [
  'responsible for', 'responsibilities included', 'duties included', 'helped', 'helped with', 'assisted',
  'assisted with', 'worked on', 'worked with', 'involved in', 'tasked with', 'participated in', 'in charge of',
  'handled', 'did', 'was part of',
];

export const BUZZWORDS = [
  'results-driven', 'results driven', 'detail-oriented', 'detail oriented', 'go-getter', 'synergy', 'synergies',
  'team player', 'hard-working', 'hardworking', 'self-starter', 'think outside the box', 'dynamic',
  'passionate', 'proven track record', 'best of breed', 'rockstar', 'ninja', 'guru', 'motivated individual',
  'excellent communication skills', 'fast-paced environment', 'value-add', 'leverage', 'leveraged',
];

const PRONOUN_RE = /\b(I|me|my|mine|we|our|us)\b/;
// Digits inside product and exam names are not achievements ("Microsoft 365", "Windows 11", "AZ-900").
const PRODUCT_NUMBERS = /\b(microsoft|office|m|dynamics)\s?365\b|\bwindows\s(server\s)?\d+\b|\b[a-z]{2,3}-\d{3}\b|\bu-verse\b|\b(ipv[46]|tls\s?1\.\d|wi-fi\s?\d)\b/gi;
const NUMBER_RE =/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|hundred|thousand|dozen|half)\b/i;

/** Every bullet with its location. */
function eachBullet(p, fn) {
  (p.work || []).forEach((w) => (w.highlights || []).forEach((h, i) => fn(h, `${w.position} | ${w.name}, bullet ${i + 1}`, w, i)));
}

function isCurrent(w) { return !w.endDate; }

export const RULES = [
  {
    id: 'weak-verb', severity: 'warn', title: 'Weak opening',
    why: 'Bullets that start with "Responsible for" or "Helped" describe a job, not what you achieved. Recruiters skim the first two words.',
    fix: 'Start with a strong verb for what you did: Migrated, Cut, Led, Built, Resolved, Automated.',
    check(p) {
      const out = [];
      eachBullet(p, (h, where) => {
        const start = h.trim().toLowerCase();
        const hit = WEAK_STARTS.find((w) => start.startsWith(w + ' ') || start === w);
        if (hit) out.push({ where, text: h, detail: `starts with "${hit}"` });
      });
      return out;
    },
  },
  {
    id: 'no-number', severity: 'info', title: 'No numbers in this role',
    why: 'Numbers (counts, percentages, time saved, team size) make claims concrete and are what readers remember.',
    fix: 'If it is true, add a figure to one bullet: tickets a week, users supported, % faster, team size.',
    check(p) {
      return (p.work || [])
        .filter((w) => (w.highlights || []).length >= 2)
        .filter((w) => ![w.summary || '', ...w.highlights].some((h) => NUMBER_RE.test(h.replace(PRODUCT_NUMBERS, ''))))
        .map((w) => ({ where: `${w.position} | ${w.name}`, text: w.highlights[0] }));
    },
  },
  {
    id: 'pronoun', severity: 'warn', title: 'Personal pronoun in a bullet',
    why: 'Resume bullets are read as first person already; "I" and "my" waste space and read as informal.',
    fix: 'Drop the pronoun: "I managed the queue" becomes "Managed the queue".',
    check(p) {
      const out = [];
      eachBullet(p, (h, where) => { const m = h.match(PRONOUN_RE); if (m) out.push({ where, text: h, detail: `"${m[1]}"` }); });
      return out;
    },
  },
  {
    id: 'buzzword', severity: 'warn', title: 'Buzzword',
    why: 'Words like "results-driven" or "team player" are on most resumes and prove nothing.',
    fix: 'Replace the word with evidence of the trait: what you did and what changed because of it.',
    check(p) {
      const out = [];
      const test = (text, where) => {
        const low = text.toLowerCase();
        for (const b of BUZZWORDS) if (new RegExp(`\\b${b.replace(/[-\s]/g, '[-\\s]')}\\b`).test(low)) out.push({ where, text, detail: `"${b}"` });
      };
      test(p.basics?.summary || '', 'Summary');
      eachBullet(p, test);
      return out;
    },
  },
  {
    id: 'long-bullet', severity: 'info', title: 'Long bullet',
    why: 'Bullets over about two lines (roughly 220 characters) get skimmed past.',
    fix: 'Split it in two, or cut to the result and the tool you used.',
    check(p) {
      const out = [];
      eachBullet(p, (h, where) => { if (h.length > 220) out.push({ where, text: h, detail: `${h.length} characters` }); });
      return out;
    },
  },
  {
    id: 'long-summary', severity: 'info', title: 'Long summary',
    why: 'A summary over about four sentences or 700 characters is rarely read to the end.',
    fix: 'Keep who you are, what you do best, and what you want next.',
    check(p) {
      const s = p.basics?.summary || '';
      const n = sentences(s).length;
      return s.length > 700 || n > 4 ? [{ where: 'Summary', text: s.slice(0, 120) + '…', detail: `${s.length} characters, ${n} sentences` }] : [];
    },
  },
  {
    id: 'date-order', severity: 'error', title: 'End date before start date',
    why: 'Impossible dates look careless and confuse ATS date parsing.',
    fix: 'Check the dates for this role.',
    check(p) {
      return (p.work || []).filter((w) => w.endDate && w.startDate && w.endDate < w.startDate)
        .map((w) => ({ where: `${w.position} | ${w.name}`, text: `${w.startDate} to ${w.endDate}` }));
    },
  },
  {
    id: 'date-format', severity: 'warn', title: 'Mixed date precision',
    why: 'Some roles have a month and others only a year. ATS tools and readers handle one consistent format best.',
    fix: 'Use year and month (YYYY-MM) for every role.',
    check(p) {
      const dates = (p.work || []).flatMap((w) => [w.startDate, w.endDate].filter(Boolean).map((d) => ({ d, w })));
      const withMonth = dates.filter((x) => /^\d{4}-\d{2}/.test(x.d));
      const yearOnly = dates.filter((x) => /^\d{4}$/.test(x.d));
      if (!withMonth.length || !yearOnly.length) return [];
      const roles = new Map();
      for (const x of yearOnly) roles.set(x.w, [...(roles.get(x.w) || []), x.d]);
      return [...roles].map(([w, ds]) => ({ where: `${w.position} | ${w.name}`, text: ds.join(' to '), detail: 'year only' }));
    },
  },
  {
    id: 'tense', severity: 'info', title: 'Tense does not match the dates',
    why: 'Current roles read naturally in present tense and past roles in past tense; mixing them looks unedited.',
    fix: 'Past roles: "Led", "Built". Current role: "Lead", "Build", or a noun phrase.',
    check(p) {
      const out = [];
      eachBullet(p, (h, where, w) => {
        const first = h.trim().split(/\s+/)[0] || '';
        if (!isCurrent(w) && /^(manage|lead|build|support|handle|resolve|maintain|run|create|provide)s?$/i.test(first)) {
          out.push({ where, text: h, detail: `present tense "${first}" in a past role` });
        }
      });
      return out;
    },
  },
  {
    id: 'duplicate', severity: 'info', title: 'Same bullet in more than one role',
    why: 'Repeated bullets take space and suggest the roles were the same.',
    fix: 'Keep it in the role where it fits best, or say what was different each time.',
    check(p) {
      const seen = new Map(); const out = [];
      eachBullet(p, (h, where) => {
        const k = h.toLowerCase().replace(/\W+/g, ' ').trim();
        if (seen.has(k)) out.push({ where, text: h, detail: `same as ${seen.get(k)}` }); else seen.set(k, where);
      });
      return out;
    },
  },
  {
    id: 'contact', severity: 'warn', title: 'Contact details',
    why: 'Recruiters need a way to reach you; a full street address is not needed and is a privacy risk.',
    fix: 'Give an email (and a phone if you want calls); give city and country only.',
    check(p) {
      const b = p.basics || {}; const out = [];
      if (!b.email) out.push({ where: 'Basics', text: 'No email address.' });
      if (b.email && /\d{4,}|420|69|sexy|cool|babe/i.test(b.email.split('@')[0])) out.push({ where: 'Basics', text: b.email, detail: 'email may look unprofessional' });
      if (b.location?.address) out.push({ where: 'Basics', text: b.location.address, detail: 'street address' });
      return out;
    },
  },
  {
    id: 'ats-heading', severity: 'info', title: 'Unusual section name',
    why: 'ATS parsers look for standard headings (Experience, Education, Skills). Creative names can hide whole sections.',
    fix: 'Use the standard names in the PDF template.',
    check(p) {
      const custom = p['x-resumecho']?.headings || {};
      const std = /^(summary|profile|experience|work experience|employment|education|skills|certifications|projects|languages)$/i;
      return Object.entries(custom).filter(([, v]) => !std.test(v)).map(([k, v]) => ({ where: `Heading for ${k}`, text: v }));
    },
  },
];

/** Run every rule (minus muted ones). Returns findings with the rule's why and fix attached. */
export function lint(profile, { muted = [] } = {}) {
  return RULES.filter((r) => !muted.includes(r.id)).flatMap((r) =>
    r.check(profile).map((f) => ({ rule: r.id, severity: r.severity, title: r.title, why: r.why, fix: r.fix, ...f })));
}

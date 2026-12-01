// Copy prompt (BRIEF section 5, level 2): the app builds a prompt the user pastes into any
// free chatbot, then checks the answer that comes back. The app itself sends nothing.
//
//   buildPrompt(templateId, input, { includeContact }) -> { text, chars, budget, cut[], placeholders, slots }
//   parseAnswer(text) -> [{ tag, text }]
//   checkAnswer(prompt, answerText, profile) -> [{ tag, slot, original, text, flags[] }]
//
// Contact info (name, email, phone, address, profile URLs) is left out by default: it is
// replaced by placeholders such as [EMAIL] and put back when the answer is pasted in.
import { findSkills, adLines } from './match.js';
import { lint } from './lint.js';
import { workKey } from './profile.js';

export const TEMPLATE_VERSION = 1;

// ---- contact info -------------------------------------------------------------

/** Placeholder -> real value, for every contact detail in the profile. Longest values first. */
export function contactValues(profile) {
  const b = profile?.basics || {};
  const out = [];
  const add = (key, value) => { if (value && String(value).trim().length >= 2) out.push([key, String(value).trim()]); };
  add('NAME', b.name);
  const parts = String(b.name || '').split(/\s+/).filter((x) => x.length >= 3);
  if (parts.length >= 2) { add('FIRST_NAME', parts[0]); add('LAST_NAME', parts[parts.length - 1]); }
  add('EMAIL', b.email);
  add('PHONE', b.phone);
  add('ADDRESS', b.location?.address);
  add('WEBSITE', b.url);
  if (b.url) add('WEBSITE', b.url.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  (b.profiles || []).forEach((p, i) => {
    const key = /linkedin/i.test(p.network || p.url || '') ? 'LINKEDIN' : `PROFILE_URL_${i + 1}`;
    add(key, p.url);
    if (p.url) add(key, p.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''));
  });
  return out.sort((a, b) => b[1].length - a[1].length);
}

const count = (hay, needle) => hay.split(needle).length - 1;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Replace contact values with [PLACEHOLDERS]. `used` records which value each placeholder stood for. */
export function redact(text, values, used = new Map()) {
  let t = String(text || '');
  for (const [key, value] of values) {
    const wordy = /^[\p{L} .'-]+$/u.test(value);
    // Names and addresses match case-sensitively as whole words ("Mark" the name, not "mark" the verb);
    // emails, phones and URLs match anywhere, any case.
    const re = new RegExp(wordy ? `(?<![\\p{L}])${escapeRe(value)}(?![\\p{L}])` : escapeRe(value), wordy ? 'gu' : 'gi');
    t = t.replace(re, () => { if (!used.has(key)) used.set(key, value); return `[${key}]`; });
  }
  return t;
}

/** Put the real values back. The first value listed for a key wins. */
export function restore(text, values) {
  const first = new Map();
  for (const [key, value] of values) if (!first.has(key)) first.set(key, value);
  return String(text || '').replace(/\[([A-Z_0-9]+)\]/gi, (m, key) => first.get(key.toUpperCase()) ?? m);
}

// ---- templates ----------------------------------------------------------------

const RULES_FOR_AI = [
  'Do not invent anything: no new numbers, employers, dates, job titles, tools or certifications.',
  'If a bullet would be stronger with a number you do not have, write [NUMBER] and the user will fill it in.',
  'Keep each bullet under 220 characters. Start each bullet with a strong past-tense verb (present tense for a current role).',
  'No "I", "my" or "we". No buzzwords such as "results-driven", "team player" or "leverage".',
  'Keep placeholders in square brackets, such as [NAME] or [WEBSITE], exactly as they are.',
];

function roleHeader(w) {
  return `${w.position} at ${w.name} (${w.startDate || '?'} to ${w.endDate || 'present'})`;
}

export const TEMPLATES = {
  'rewrite-role': {
    title: 'Rewrite the bullets of one role',
    budget: 4000,
    build({ profile, workIndex, findings = [], keywords = [] }) {
      const w = profile.work[workIndex];
      const slots = {};
      const bullets = (w.highlights || []).map((text, i) => { slots[`BULLET ${i + 1}`] = { kind: 'bullet', key: workKey(w), i, original: text }; return `BULLET ${i + 1}: ${text}`; });
      const issues = findings.map((f) => `- ${f.where.replace(/^.*, (bullet \d+)$/, '$1')}: ${f.title}${f.detail ? ` (${f.detail})` : ''}. ${f.fix}`);
      const parts = [
        'You are helping me improve my resume. Rewrite the bullets of this role so they read stronger.',
        '',
        `Role: ${roleHeader(w)}`,
        w.summary ? `Intro line: ${w.summary}` : null,
        '',
        'Current bullets:',
        ...bullets,
        issues.length ? '' : null,
        issues.length ? 'Problems a resume checker found:' : null,
        ...issues,
        keywords.length ? '' : null,
        keywords.length ? `If (and only if) these bullets already show it, make these keywords visible: ${keywords.join(', ')}.` : null,
        '',
        'Rules:',
        ...RULES_FOR_AI.map((r) => `- ${r}`),
        '',
        `Answer with exactly ${bullets.length} lines, one per bullet, in the same order, and nothing else:`,
        'BULLET 1: <new text>',
        'BULLET 2: <new text>',
      ];
      return { sections: [{ id: 'main', text: parts.filter((x) => x !== null).join('\n') }], slots };
    },
  },
  tailor: {
    title: 'Tailor summary and bullets to a job ad',
    budget: 7000,
    build({ profile, adText, match, maxRoles = 3 }) {
      const weights = new Map((match?.terms || []).map((t) => [t.id, t.weight]));
      const score = (text) => findSkills(text).reduce((s, id) => s + (weights.get(id) || 0), 0);
      const roles = (profile.work || []).map((w, idx) => ({ w, idx, s: score([w.position, w.summary || '', ...(w.highlights || [])].join('\n')) }))
        .sort((a, b) => b.s - a.s || a.idx - b.idx).slice(0, maxRoles).sort((a, b) => a.idx - b.idx);
      const slots = { SUMMARY: { kind: 'summary', original: profile.basics?.summary || '' } };
      const roleText = roles.map(({ w }, r) => [
        `ROLE ${r + 1}: ${roleHeader(w)}`,
        ...(w.highlights || []).map((text, i) => { slots[`R${r + 1}-B${i + 1}`] = { kind: 'bullet', key: workKey(w), i, original: text }; return `R${r + 1}-B${i + 1}: ${text}`; }),
      ].join('\n'));
      const missing = (match?.terms || []).filter((t) => t.status !== 'evidence').map((t) => t.label);
      const head = [
        'You are helping me tailor my resume to the job ad below. Rewrite my summary and the bullets listed, so the parts that match this job come first and use the ad\'s words where they are true for me.',
        '',
        `SUMMARY: ${slots.SUMMARY.original}`,
        '',
        ...roleText.flatMap((t) => [t, '']),
        missing.length ? `The ad asks for these, and my bullets do not show them yet: ${missing.slice(0, 12).join(', ')}. Mention one only where the bullet is already about it; never add a skill I did not list.` : null,
        '',
        'Rules:',
        ...RULES_FOR_AI.map((r) => `- ${r}`),
        '',
        'Answer with one line per item, using the same tags, and nothing else:',
        'SUMMARY: <new summary, at most 4 sentences>',
        'R1-B1: <new bullet>',
      ].filter((x) => x !== null).join('\n');
      return { sections: [{ id: 'main', text: head }, { id: 'ad', text: adText || '', label: 'The job ad' }], slots };
    },
  },
};

/** Shorten a job ad: keep title, requirements and duties; drop the rest first. */
export function trimAd(adText, maxChars) {
  const lines = adLines(adText).filter((l) => l.line.trim());
  const keep = (sections) => lines.filter((l) => sections.includes(l.section)).map((l) => l.line.trim()).join('\n');
  const steps = [
    ['title', 'required', 'duties', 'nice', 'other'],
    ['title', 'required', 'duties', 'nice'],
    ['title', 'required', 'duties'],
    ['title', 'required'],
  ];
  for (const s of steps) {
    const t = keep(s);
    if (t.length <= maxChars) return { text: t, cut: s.length < 5 };
  }
  return { text: keep(['title', 'required']).slice(0, Math.max(0, maxChars - 1)) + '…', cut: true };
}

export function buildPrompt(templateId, input, { includeContact = false } = {}) {
  const tpl = TEMPLATES[templateId];
  const values = contactValues(input.profile);
  const { sections, slots } = tpl.build(input);
  const used = new Map();
  const fix = (t) => (includeContact ? t : redact(t, values, used));
  const main = fix(sections.find((s) => s.id === 'main').text);
  const cut = [];
  let text = main;
  const ad = sections.find((s) => s.id === 'ad');
  if (ad && ad.text.trim()) {
    const room = tpl.budget - main.length - 40;
    const trimmed = trimAd(ad.text, Math.max(500, room));
    if (trimmed.cut) cut.push('Parts of the job ad (company blurb, benefits, nice-to-haves) were cut to keep the prompt short.');
    text = `${main}\n\n--- ${ad.label} ---\n${fix(trimmed.text)}`;
  }
  if (text.length > tpl.budget) cut.push(`The prompt is ${text.length} characters, over the ${tpl.budget} budget. Some free chatbots may cut it off.`);
  return {
    templateId, version: TEMPLATE_VERSION, text, chars: text.length, budget: tpl.budget, cut, includeContact,
    // Which contact details were actually swapped out (the rules text mentions [NAME] itself, so count only new ones).
    placeholders: includeContact ? [] : [...new Set(values.map(([k]) => k))].filter((k) => count(text, `[${k}]`) > count(sections.map((s) => s.text).join('\n'), `[${k}]`)),
    // For restoring: the values actually swapped out first, then every other known value.
    values: [...used.entries(), ...values], slots,
  };
}

// ---- answer -------------------------------------------------------------------

const TAG_RE = /^\s*(?:[-*>#]+\s*)?(?:\*\*|__)?\s*(SUMMARY|BULLET\s*\d+|R\d+\s*-\s*B\d+)\s*(?:\*\*|__)?\s*[:.)\-–]\s*(?:\*\*|__)?\s*(.*)$/i;

/** Tagged lines from a chatbot answer. Untagged lines continue the line above. */
export function parseAnswer(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const m = raw.match(TAG_RE);
    if (m) {
      const tag = m[1].toUpperCase().replace(/\s+/g, ' ').replace(/\s*-\s*/, '-').replace(/^BULLET ?/, 'BULLET ');
      out.push({ tag, text: m[2] });
    } else if (out.length && raw.trim() && !/^```/.test(raw.trim())) {
      out[out.length - 1].text += ' ' + raw.trim();
    }
  }
  return out.map((x) => ({ tag: x.tag, text: x.text.replace(/\*\*|__/g, '').replace(/^["“]|["”]$/g, '').trim() })).filter((x) => x.text);
}

const COMMON_CAPS = new Set(['I', 'A', 'An', 'The', 'And', 'Or', 'For', 'With', 'In', 'On', 'At', 'To', 'Of', 'By', 'As', 'From', 'Into', 'Across', 'Over', 'Under', 'Up', 'Out', 'Day', 'Week', 'Month', 'Year', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'IT', 'NUMBER']);
const PRODUCT_NUMBERS =/\b(microsoft|office|m|dynamics)\s?365\b|\bwindows\s(server\s)?\d+\b|\b[a-z]{2,3}-\d{3}\b/gi;
const numbersIn = (t) => new Set((String(t).replace(PRODUCT_NUMBERS, '').match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '')));

/** Check each answered line: placeholders left, possibly made-up numbers or tools, length, linter rules. */
export function checkAnswer(prompt, answerText, profile, { targets = [] } = {}) {
  const lines = parseAnswer(answerText);
  const profileText = JSON.stringify(profile);
  const knownNumbers = numbersIn(profileText);
  const knownSkills = new Set(findSkills(profileText));
  const targetIds = new Map(targets.map((t) => [t.id, t.label]));
  const seen = new Set();
  const results = lines.map(({ tag, text }) => {
    const slot = prompt.slots[tag];
    const restored = prompt.includeContact ? text : restore(text, prompt.values);
    const flags = [];
    if (!slot) flags.push({ kind: 'bad', text: `Unknown tag ${tag}: not in the prompt` });
    if (seen.has(tag)) flags.push({ kind: 'warn', text: 'Answered twice; the last one counts' });
    seen.add(tag);
    const leftover = restored.match(/\[[A-Z_ ]+\]/g);
    if (leftover) flags.push({ kind: 'warn', text: `Fill in ${[...new Set(leftover)].join(', ')}` });
    const newNums = [...numbersIn(restored)].filter((n) => !knownNumbers.has(n));
    if (newNums.length) flags.push({ kind: 'bad', text: `Possibly made up: ${newNums.join(', ')} (not in your profile)` });
    const newTools = [...new Set(findSkills(restored))].filter((id) => !knownSkills.has(id));
    // Names of tools, companies and places the skills list does not know: any capitalised word
    // (not the first word) or acronym that appears nowhere in the profile.
    const lowProfile = profileText.toLowerCase();
    // (A capital right after ". ! ? :" starts a sentence and is not counted.)
    const newNames = [...new Set((restored.match(/(?<=[^\s.!?:;]\s+)[A-Z][A-Za-z0-9+#.]*[A-Za-z0-9+#]|\b[A-Z]{2,}[0-9]*\b/g) || [])
      .filter((w) => !COMMON_CAPS.has(w) && !lowProfile.includes(w.toLowerCase())))];
    const made = [...newTools, ...newNames.filter((n) => !newTools.some((id) => id.toLowerCase() === n.toLowerCase()))];
    if (made.length) flags.push({ kind: 'bad', text: `Possibly made up: ${made.join(', ')} (not in your profile)` });
    const landed = [...new Set(findSkills(restored))].filter((id) => targetIds.has(id) && !findSkills(slot?.original || '').includes(id));
    if (landed.length) flags.push({ kind: 'ok', text: `Now shows: ${landed.map((id) => targetIds.get(id)).join(', ')}` });
    if (slot?.kind === 'bullet') {
      const w = (profile.work || []).find((x) => workKey(x) === slot.key);
      const probe = { basics: { name: 'x', email: 'x@x', summary: 'x' }, work: [{ name: 'x', position: 'x', startDate: w?.startDate || '2020-01', endDate: w?.endDate, highlights: [restored] }] };
      for (const f of lint(probe).filter((f) => ['weak-verb', 'pronoun', 'buzzword', 'long-bullet', 'tense'].includes(f.rule))) {
        flags.push({ kind: 'warn', text: `${f.title}${f.detail ? ` (${f.detail})` : ''}` });
      }
    }
    if (slot?.kind === 'summary' && restored.length > 700) flags.push({ kind: 'warn', text: `Long summary (${restored.length} characters)` });
    if (slot && restored.trim() === slot.original.trim()) flags.push({ kind: 'info', text: 'Unchanged' });
    return { tag, slot, original: slot?.original ?? '', text: restored, flags };
  });
  const missingTags = Object.keys(prompt.slots).filter((t) => !seen.has(t));
  return { lines: results, missingTags };
}

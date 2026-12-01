// Build extension/data/skills-esco.js from the ESCO knowledge skills pulled by tools/pull-esco.mjs.
//
//   node tools/build-esco.mjs [path/to/esco-knowledge-en.json]
//
// ESCO is reused under Commission Decision 2011/833/EU: free for any purpose, with the credit
// "This service uses the ESCO classification of the European Commission." and any modified
// version marked as such. What this script changes (also written into the output header):
//   - keeps only "knowledge" skills (the pull already does), in English
//   - label = ESCO preferred label; a bracketed note is dropped from the matched name
//     ("Python (computer programming)" -> also "Python")
//   - alt = ESCO alternative labels of 1-4 words, plus the label without a trailing
//     "principles" / "techniques" / ... word when what is left is still specific
//   - drops entries whose names duplicate the hand-written or O*NET lists (those win)
//   - drops long labels (over 5 words), broad single words ("management", "law") and one-word
//     names that are neither a name, an acronym nor a field of study ("cameras", "betting"),
//     as labels and as short names, because they would match ordinary job-ad text
//   - entries with a one-word name written with capitals in ESCO ("ABAP", "LEDs", "Unity") match
//     only as written, so "Led a team" is not "LEDs"
//   - related = up to 5 other kept entries under the same ESCO broader concept
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tokens, stem, slug } from '../extension/lib/text.js';
import { PROJECT_SKILLS } from '../extension/data/skills-project.js';
import { ONET_SKILLS } from '../extension/data/skills-onet.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const input = process.argv[2] || `${root}data-src/esco/esco-knowledge-en.json`;
const output = `${root}extension/data/skills-esco.js`;

// Broad words that appear in most job ads; as a whole label or short name they would match noise.
const BROAD = new Set(`management business law ethics communication communications marketing sales finance economics
psychology sociology history geography biology chemistry physics mathematics statistics engineering design art arts music
literature philosophy religion languages language grammar spelling english health safety security quality logistics
education teaching learning training research science sciences technology technologies products product services service
customer customers people culture policy policies strategy strategies planning operations administration accounting
procurement purchasing tourism hospitality agriculture forestry fishing transport construction manufacturing energy
environment media journalism advertising nutrition medicine pharmacology anatomy physiology pathology pedagogy
communication principles legislation regulations standards procedures processes methods techniques tools equipment
materials types characteristics islamism electronics ict texture symmetry`.split(/\s+/).filter(Boolean));

const TRAILING = /\s+(principles|techniques|methods|methodologies|theory|theories|practices|concepts|procedures|processes|tools|systems|fundamentals|basics)$/i;

// A one-word name is only specific enough when it is a name (capital or acronym: "ABAP", "Arabic"),
// has a digit or symbol, or names a field of study ("cardiology", "biomechanics", "cartography").
const FIELD = /(logy|logies|ics|graphy|metry|nomy|sophy|therapy|iatry|surgery|ture|ism)$/;
const specificWord = (p) => /^[A-Z]/.test(p) || /[0-9+#.]/.test(p) || FIELD.test(p.toLowerCase());

// A lowercase one-word alternative label is kept only when it is a spelling of the label itself
// ("bio-ethics" for "bioethics"); ESCO also lists looser neighbours ("electronics" for battery
// components, "photography" for cinematography) that would point a job ad at the wrong skill.
const sameRoot = (alt, label) => { const a = alt.toLowerCase().replace(/[^a-z]/g, ''); return label.toLowerCase().split(/[^a-z]+/).some((w) => w.length >= 4 && (a.startsWith(w.slice(0, 5)) || w.startsWith(a.slice(0, 5)))) || label.toLowerCase().replace(/[^a-z]/g, '').startsWith(a.slice(0, 6)); };

const key = (p) => tokens(p).map(stem).join(' ');
const words = (p) => tokens(p).length;
const broad = (p) => { const t = tokens(p).map(stem); return t.length === 1 && (BROAD.has(t[0]) || BROAD.has(tokens(p)[0]) || t[0].length < 3); };

const taken = new Set();
for (const s of [...PROJECT_SKILLS, ...ONET_SKILLS]) for (const p of [s.label, ...s.alt]) taken.add(key(p));

const data = JSON.parse(readFileSync(input, 'utf8'));
const entries = [];
let droppedLong = 0, droppedBroad = 0, droppedDup = 0;

for (const s of data.skills) {
  const label = s.label.trim();
  const core = label.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (words(core) > 5) { droppedLong++; continue; }
  if (broad(core) || (words(core) === 1 && !specificWord(core))) { droppedBroad++; continue; }
  const k = key(core);
  if (!k || taken.has(k) || taken.has(key(label))) { droppedDup++; continue; }

  const alt = new Set();
  if (core !== label) alt.add(core);
  const trimmed = core.replace(TRAILING, '');
  if (trimmed !== core && !broad(trimmed) && (words(trimmed) > 1 || specificWord(trimmed))) alt.add(trimmed);
  for (const a of s.alt || []) {
    const c = a.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (c && words(c) <= 4 && !broad(c) && (words(c) > 1 || /^[A-Z]|[0-9+#]/.test(c) || (specificWord(c) && sameRoot(c, core))) && c.toLowerCase() !== label.toLowerCase()) alt.add(c);
  }
  const altList = [...alt].filter((a) => { const ak = key(a); return ak && ak !== k && !taken.has(ak); });
  taken.add(k);
  for (const a of altList) taken.add(key(a));

  // Capitalised single-word names (product or language names) match only with capitals.
  // ("Unity", "Salt") and acronyms too: lowercased, "DID", "LESS" and "LEDs" would match "did",
  // "less" and "Led a team". Lowercase phrases still match as ESCO writes them.
  const caseOnly = [core, ...altList].some((p) => words(p) === 1 && /[A-Z]/.test(p));
  entries.push({ id: `esco-${slug(core)}`, label: core, alt: altList, broader: s.broaderTitles?.[0] || (s.broader || [])[0] || '', caseOnly });
}

const byBroader = new Map();
for (const e of entries) { if (!e.broader) continue; if (!byBroader.has(e.broader)) byBroader.set(e.broader, []); byBroader.get(e.broader).push(e); }
for (const e of entries) e.related = e.broader ? byBroader.get(e.broader).filter((x) => x !== e).slice(0, 5).map((x) => x.id) : [];

const ids = new Set();
for (const e of entries) { while (ids.has(e.id)) e.id += '-x'; ids.add(e.id); }

const header = `// GENERATED by tools/build-esco.mjs. Do not edit by hand: change the script and rebuild.
//
// This service uses the ESCO classification of the European Commission.
// Source: ESCO knowledge skills, English labels, pulled ${String(data.pulled).slice(0, 10)} from the ESCO API
// (https://ec.europa.eu/esco/api). This is a modified version of ESCO: Resumecho kept
// ${entries.length} of ${data.count} knowledge skills and changed them as follows (full rules in tools/build-esco.mjs):
//   - dropped ${droppedLong} labels longer than 5 words, ${droppedBroad} broad or vague single words, and ${droppedDup} that duplicate
//     the hand-written or O*NET lists
//   - added short names: bracketed notes removed, trailing words such as "principles" removed,
//     and ESCO alternative labels of up to 4 words (a lowercase one-word one only when it is
//     a spelling of the label, not a looser neighbour)
//   - entries with a one-word capitalised name or acronym are matched only as written
//   - added "related" links to other kept skills under the same ESCO broader concept
//   - descriptions, other languages, reuse levels and URIs are not included
`;
const body = `export const ESCO_SKILLS = [\n${entries.map((e) => `  ${JSON.stringify({ id: e.id, label: e.label, alt: e.alt, related: e.related, source: 'esco', ...(e.caseOnly ? { caseOnly: true } : {}) })},`).join('\n')}\n];\n`;
writeFileSync(output, header + '\n' + body);
console.log(`ESCO: ${data.count} knowledge skills, kept ${entries.length}; dropped ${droppedLong} long, ${droppedBroad} broad, ${droppedDup} duplicates.`);
console.log(`Wrote ${output} (${Math.round((header.length + body.length) / 1024)} KB).`);

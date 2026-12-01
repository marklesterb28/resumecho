// Build extension/data/skills-onet.js from the O*NET 31.0 Database "Software Skills" file.
//
//   node tools/build-skills.mjs [path/to/Software Skills.txt]
//
// Default input: data-src/onet/Software Skills.txt (gitignored; download db_31_0_text.zip from
// https://www.onetcenter.org/database.html and extract that one file).
//
// What it keeps and changes (listed in the output header too, as the O*NET licence page asks):
//   - products named for 2 or more occupations (drops one-off entries), Hot Technology kept always
//   - label = the O*NET "Workplace Example" as written
//   - alt = the name without a leading vendor ("Atlassian JIRA" -> "JIRA"), without a
//     trailing " software", and without a bracketed part, when that short form is safe to match
//   - related = up to 5 of the most common other products in the same O*NET category
//   - entries whose names collide with the hand-written list (skills-project.js) are dropped;
//     the hand-written entry wins
//   - single common English words ("Box", "Square") are dropped as labels and as short names,
//     because they would match ordinary job-ad text
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tokens, stem, slug } from '../extension/lib/text.js';
import { PROJECT_SKILLS } from '../extension/data/skills-project.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const input = process.argv[2] || `${root}data-src/onet/Software Skills.txt`;
const output = `${root}extension/data/skills-onet.js`;

const VENDORS = ['Microsoft', 'Autodesk', 'Adobe', 'Atlassian', 'Oracle', 'SAP', 'IBM', 'Google', 'Apple', 'Amazon', 'Intuit',
  'Salesforce', 'Cisco', 'VMware', 'Citrix', 'Dassault Systemes', 'Bentley', 'Esri', 'SAS', 'Sage', 'Epic Systems', 'Cerner', 'Red Hat',
  'Hewlett Packard', 'HP', 'Dell', 'Symantec', 'McAfee', 'Trimble', 'Siemens', 'PTC', 'Corel', 'Apache', 'Facebook', 'Meta', 'Twitter',
  'Mozilla', 'Infor', 'Workday', 'ServiceNow', 'Zoho', 'Kronos', 'UKG', 'Blackbaud', 'Bloomberg', 'Thomson Reuters', 'Wolters Kluwer',
  'Elsevier', 'Unity Technologies', 'Epic Games', 'JetBrains', 'GitHub', 'Smartsheet', 'Tableau', 'Qlik', 'MathWorks', 'Wolfram Research',
  'Minitab', 'IBM SPSS', 'Stata', 'The MathWorks', 'Ansys', 'Altair', 'Hexagon', 'Nuance', 'Avid', 'Sony', 'Apple Final', 'Quark', 'Bluebeam'];

// Short names that are ordinary words, or too vague to match on their own.
const COMMON = new Set(`access word project publisher teams outlook office live edge pages numbers keynote photos mail notes sheets docs drive
forms slides sites calendar contacts maps meet chat box square slack zoom basecamp monday asana trello notion target sage oracle
dynamics project online excel? visio? bridge connect central express pro plus studio suite manager server cloud desktop mobile
designer builder planner works point view link one go hub base core flow lens shield vault sentinel guardian atlas compass
navigator pilot pulse spark wave fusion catalyst summit vision insight insights focus quest edge prime pulse map maps time clock
schedule scheduler tracker reports report dashboard portal assistant genius expert master basic standard enterprise professional
global network networks data database information system systems solutions solution services service tools tool kit toolkit
`.split(/\s+/).filter((w) => w && !w.endsWith('?')));

// Real product names that are also ordinary words: kept, but matched only when written with
// the same capitals ("Swift", "React", "Chef"), never as "swift" or "react" in plain text.
const CASE_ONLY = new Set(`swift react puppet chef snowflake blink loom seesaw pascal ada maya hive pig ant bamboo domino flex
fluent inventor director painter audition millennium google eiffel ruby scala django selenium spark kafka airflow terraform
angular bootstrap tadpoles appletree canu act! quicken nearpod padlet`.split(/\s+/).filter(Boolean));

// A short form is only safe when it still looks like a product name: two or more words, or a
// capital, digit or symbol after the first letter ("PowerPoint", "PL/SQL", "DB2"), or a known product.
const KNOWN_SHORT = new Set(['excel', 'visio', 'acrobat', 'photoshop', 'illustrator', 'indesign', 'java', 'autocad', 'matlab',
  'salesforce', 'quickbooks', 'peoplesoft', 'meditech', 'catia', 'dreamweaver', 'solidworks', 'blackboard', 'hyperion', 'microstation',
  'hadoop', 'revit', 'confluence', 'mathematica', 'cassandra', 'eloqua', 'taleo', 'solaris', 'redshift', 'webex', 'solr', 'websphere',
  'firefox', 'groovy', 'struts', 'tomcat', 'safari', 'loadrunner', 'onenote', 'pagemaker', 'dynamodb', 'wildfly', 'simulink', 'hubspot',
  'visualforce', 'workday', 'gmail', 'alteryx', 'kinesis', 'westlaw', 'abaqus', 'frontpage', 'captivate', 'coldfusion', 'hbase', 'yardi',
  'actionscript', 'openshift', 'maven', 'imovie', 'framemaker', 'quattropro', 'powerbuilder', 'procore', 'jmp', 'iis', 'hris', 'aix', 'esri']);
const productLike = (s) => s.trim().split(/\s+/).length >= 2 || /[A-Z0-9+#/.\-]/.test(s.trim().slice(1)) || KNOWN_SHORT.has(s.trim().toLowerCase());

// Short names job ads use that the rules above cannot derive.
const EXTRA_SHORT = {
  'Epic Systems': ['Epic', 'Epic EHR', 'Epic EMR'],
  'Cerner Millennium': ['Cerner'],
  'Oracle E-Business Suite Financials': ['Oracle Financials', 'Oracle EBS'],
  'SAP Business Objects': ['BusinessObjects'],
};
CASE_ONLY.add('epic');
const EXTRA_SET = new Set(Object.values(EXTRA_SHORT).flat());

const lines = readFileSync(input, 'utf8').split(/\r?\n/).filter(Boolean);
const head = lines.shift().split('\t');
const col = (name) => head.indexOf(name);
const [cEx, cCat, cHot] = [col('Workplace Example'), col('Element Name'), col('Hot Technology')];
if (cEx < 0 || cCat < 0) throw new Error(`Unexpected columns: ${head.join(' | ')}`);

const byName = new Map();
for (const l of lines) {
  const f = l.split('\t');
  const name = f[cEx].trim();
  const e = byName.get(name) || { name, cats: new Map(), occ: 0, hot: false };
  e.occ++;
  e.cats.set(f[cCat], (e.cats.get(f[cCat]) || 0) + 1);
  if (f[cHot] === 'Y') e.hot = true;
  byName.set(name, e);
}

const key = (phrase) => tokens(phrase).map(stem).join(' ');
const taken = new Set();
for (const s of PROJECT_SKILLS) for (const p of [s.label, ...s.alt]) taken.add(key(p));

const isCommon = (phrase) => { if (EXTRA_SET.has(phrase)) return false; const t = tokens(phrase); return t.length === 1 && (COMMON.has(t[0]) || t[0].length < 3); };

function shortForms(name) {
  const out = new Set();
  let n = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim(); // "Structured query language (SQL)" -> also below
  const paren = name.match(/\(([^)]+)\)/);
  if (paren && /^[A-Z0-9.+#/ -]{2,12}$/.test(paren[1])) out.add(paren[1].trim()); // "(SQL)"
  if (n !== name) out.add(n);
  for (const v of VENDORS.sort((a, b) => b.length - a.length)) {
    if (n.startsWith(v + ' ') && n.length > v.length + 3) { out.add(n.slice(v.length + 1)); break; }
  }
  for (const s of [...out, n]) if (/ software$/i.test(s) && s.length > 9) out.add(s.replace(/ software$/i, ''));
  return [...[...out].filter((s) => s && s !== name && productLike(s)), ...(EXTRA_SHORT[name] || [])];
}

const kept = [...byName.values()].filter((e) => e.occ >= 2 || e.hot);
const entries = [];
let droppedCollide = 0, droppedCommon = 0;
for (const e of kept.sort((a, b) => b.occ - a.occ || a.name.localeCompare(b.name))) {
  if (isCommon(e.name)) { droppedCommon++; continue; }
  const k = key(e.name);
  if (!k || taken.has(k)) { droppedCollide++; continue; }
  const alt = shortForms(e.name).filter((a) => { const ak = key(a); return ak && !taken.has(ak) && !isCommon(a); });
  taken.add(k);
  for (const a of alt) taken.add(key(a));
  const cat = [...e.cats.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const caseOnly = [e.name, ...alt].some((p) => tokens(p).length === 1 && CASE_ONLY.has(tokens(p)[0]));
  entries.push({ id: `onet-${slug(e.name)}`, label: e.name, alt, cat, occ: e.occ, hot: e.hot, caseOnly });
}

// related: most common products in the same category
const byCat = new Map();
for (const e of entries) { if (!byCat.has(e.cat)) byCat.set(e.cat, []); byCat.get(e.cat).push(e); }
for (const e of entries) e.related = byCat.get(e.cat).filter((x) => x !== e).slice(0, 5).map((x) => x.id);

const ids = new Set();
for (const e of entries) { while (ids.has(e.id)) e.id += '-x'; ids.add(e.id); }

const header = `// GENERATED by tools/build-skills.mjs. Do not edit by hand: change the script and rebuild.
//
// This file includes information from the O*NET 31.0 Database by the U.S. Department of Labor,
// Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license
// (https://creativecommons.org/licenses/by/4.0/). O*NET® is a trademark of USDOL/ETA.
// Resumecho has modified all or some of this information. USDOL/ETA has not approved,
// endorsed, or tested these modifications.
//
// Source file: "Software Skills.txt" (O*NET 31.0 Database, https://www.onetcenter.org/database.html).
// Changes made (the full rules are in tools/build-skills.mjs):
//   - kept ${entries.length} of ${byName.size} product names: those named for 2+ occupations or marked Hot Technology,
//     minus ${droppedCollide} that duplicate the hand-written list and ${droppedCommon} that are single common words
//   - added short names (vendor removed, " software" removed, bracketed acronym), dropped when ambiguous
//   - names that are also ordinary words ("Swift", "Chef") are marked caseOnly: matched only with capitals
//   - added "related" links to other common products in the same O*NET category
//   - occupation codes, In Demand flags and category codes are not included
`;

const body = `export const ONET_SKILLS = [\n${entries.map((e) => `  ${JSON.stringify({ id: e.id, label: e.label, alt: e.alt, related: e.related, source: 'onet', cat: e.cat, ...(e.caseOnly ? { caseOnly: true } : {}) })},`).join('\n')}\n];\n`;
writeFileSync(output, header + '\n' + body);
console.log(`O*NET: ${byName.size} products, kept ${entries.length}, dropped ${droppedCollide} duplicates of the hand-written list and ${droppedCommon} common words.`);
console.log(`Wrote ${output} (${Math.round((header.length + body.length) / 1024)} KB).`);

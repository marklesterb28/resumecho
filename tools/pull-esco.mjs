// Pull the ESCO knowledge skills (English) from the public ESCO API into data-src/esco/.
//
//   node tools/pull-esco.mjs
//
// Why the API: the ESCO CSV download form was broken on 2026-11-25. The API needs no key.
// It lists every skill through /search (no text = all), but cannot filter by skill type, so
// all pages are read and only "knowledge" skills are kept. Their full records (with
// alternative labels) are then fetched 20 at a time through /resource/skill?uris=...
// Only English labels are written. About 75 MB is transferred; the output is a few MB.
//
// ESCO terms: free reuse for any purpose (Commission Decision 2011/833/EU), with the credit
// "This service uses the ESCO classification of the European Commission." and any modified
// version marked as such.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://ec.europa.eu/esco/api';
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = `${root}data-src/esco`;
const out = `${dir}/esco-knowledge-en.json`;
const listCache = `${dir}/esco-knowledge-list.json`;
mkdirSync(dir, { recursive: true });

const PAGE = 100, BATCH = 20, PAUSE = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tail = (u) => String(u || '').split('/').pop();
let bytes = 0;

async function get(path, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${API}/${path}`, { headers: { accept: 'application/json' } });
      const t = await r.text();
      bytes += t.length;
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 120)}`);
      return JSON.parse(t);
    } catch (e) {
      if (i >= tries) throw e;
      console.log(`  retry ${i} after: ${e.message}`);
      await sleep(2000 * i);
    }
  }
}

// 1. List all skills, keep knowledge ones.
let knowledge;
if (existsSync(listCache)) {
  knowledge = JSON.parse(readFileSync(listCache, 'utf8'));
  console.log(`Using cached list: ${knowledge.length} knowledge skills`);
} else {
  knowledge = [];
  const first = await get(`search?language=en&type=skill&limit=${PAGE}&full=false&offset=0`);
  const total = first.total;
  const pages = Math.ceil(total / PAGE);
  console.log(`ESCO lists ${total} skills, ${pages} pages`);
  for (let p = 0; p < pages; p++) {
    const j = p === 0 ? first : await get(`search?language=en&type=skill&limit=${PAGE}&full=false&offset=${p}`);
    for (const x of j._embedded?.results || []) {
      if ((x.hasSkillType || []).some((t) => t.endsWith('/knowledge'))) {
        knowledge.push({ uri: x.uri, label: x.preferredLabel?.en || x.title, reuse: (x.hasReuseLevel || []).map(tail), broader: (x.broaderHierarchyConcept || []) });
      }
    }
    if (p % 10 === 0) console.log(`  page ${p + 1}/${pages}, ${knowledge.length} knowledge so far, ${(bytes / 1e6).toFixed(1)} MB`);
    await sleep(PAUSE);
  }
  const seen = new Set();
  knowledge = knowledge.filter((k) => !seen.has(k.uri) && seen.add(k.uri));
  writeFileSync(listCache, JSON.stringify(knowledge));
  console.log(`Knowledge skills: ${knowledge.length}`);
}

// 2. Full records for alternative labels and the broader concept titles.
// Some ESCO records make the API fail with HTTP 500 (seen 2026-11-25: "More than one value found
// for field 'hasSkillType'"). A failing batch is retried one record at a time; a record that still
// fails keeps its preferred label only. Fetched records are saved so a rerun continues.
const detailCache = `${dir}/esco-knowledge-details.json`;
const done = existsSync(detailCache) ? JSON.parse(readFileSync(detailCache, 'utf8')) : {};
const failed = [];
const byUri = new Map(knowledge.map((k) => [k.uri, { ...k, alt: [], broaderTitles: [] }]));
const uris = [...byUri.keys()];
const query = (part) => `resource/skill?language=en&${part.map((u) => 'uris=' + encodeURIComponent(u)).join('&')}`;
for (let i = 0; i < uris.length; i += BATCH) {
  const part = uris.slice(i, i + BATCH).filter((u) => !done[u]);
  if (!part.length) continue;
  let records = [];
  try {
    records = Object.values((await get(query(part), 2))._embedded || {});
  } catch {
    for (const u of part) {
      try { records.push(...Object.values((await get(query([u]), 2))._embedded || {})); } catch { failed.push(u); done[u] = { failed: true }; }
      await sleep(PAUSE);
    }
  }
  for (const it of records) {
    done[it.uri] = { label: it.preferredLabel?.en, alt: it.alternativeLabel?.en || [], description: (it.description?.en?.literal || '').slice(0, 300),
      broaderTitles: (it._links?.broaderConcept || it._links?.broaderHierarchyConcept || []).map((b) => b.title).filter(Boolean) };
  }
  writeFileSync(detailCache, JSON.stringify(done));
  if ((i / BATCH) % 15 === 0) console.log(`  details ${Math.min(i + BATCH, uris.length)}/${uris.length}, ${(bytes / 1e6).toFixed(1)} MB, ${failed.length} failed`);
  await sleep(PAUSE);
}
for (const [uri, d] of Object.entries(done)) {
  const e = byUri.get(uri);
  if (!e || d.failed) continue;
  e.label = d.label || e.label; e.alt = d.alt; e.description = d.description; e.broaderTitles = d.broaderTitles;
}
const list = [...byUri.values()].sort((a, b) => a.label.localeCompare(b.label));
writeFileSync(out, JSON.stringify({ source: 'ESCO API (https://ec.europa.eu/esco/api)', pulled: new Date().toISOString(), count: list.length, skills: list }, null, 1));
console.log(`Failed records (label only): ${failed.length}`);
console.log(`Done: ${list.length} knowledge skills, ${list.filter((x) => x.alt.length).length} with alt labels. Transferred ${(bytes / 1e6).toFixed(1)} MB. Wrote ${out}`);

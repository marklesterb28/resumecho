import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, renderAll } from '../extension/lib/renderers.js';
import { diff, lineDiff, wordDiff, snapshot } from '../extension/lib/diff.js';
import { validate, workKey } from '../extension/lib/profile.js';
import { siteForUrl } from '../extension/lib/sites.js';
import { fmtRange, stripUrls, tokens } from '../extension/lib/text.js';
import { analyzeAd, findSkills, matchProfile } from '../extension/lib/match.js';
import { applyTailoring, suggestTailoring } from '../extension/lib/tailor.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const ad = readFileSync(new URL('../extension/data/sample-job-ad.txt', import.meta.url), 'utf8');
const field = (r, key) => r.fields.find((f) => f.key === key);

test('sample profile is valid', () => assert.deepEqual(validate(sample()), []));

test('validate reports missing basics', () => {
  assert.ok(validate({ basics: {} }).some((e) => e.includes('basics.name')));
});

test('text helpers', () => {
  assert.equal(fmtRange('2021-10', undefined), 'Oct 2021 – Present');
  assert.equal(stripUrls('Built glitchwall (see https://x.y/z). Done'), 'Built glitchwall (see). Done');
  assert.deepEqual(tokens('SC-300, C# and Node.js / AD DS'), ['sc-300', 'c#', 'and', 'node.js', 'ad', 'ds']);
});

test('site detection from URL', () => {
  assert.equal(siteForUrl('https://www.linkedin.com/in/me/edit/forms/summary/')?.id, 'linkedin');
  assert.equal(siteForUrl('https://ph.jobstreet.com/profile/me')?.id, 'seek');
  assert.equal(siteForUrl('https://example.com/'), null);
});

test('every site renders the sample', () => {
  const all = renderAll(sample());
  for (const [id, r] of Object.entries(all)) assert.ok(r.fields.length > 3, id);
});

test('LinkedIn uses employer as organization and puts the client on the first line', () => {
  const p = sample();
  const r = render(p, 'linkedin');
  const k = workKey(p.work[0]);
  assert.equal(field(r, `${k}:company`).value, 'Sample MSP');
  assert.match(field(r, `${k}:description`).value, /^Client: Example Health\.\n• /);
});

test('Upwork strips links from the overview and warns', () => {
  const p = sample();
  p['x-resumecho'].sites.upwork.summary = 'See my work at https://example.com/work today.';
  const r = render(p, 'upwork');
  assert.equal(field(r, 'about').value, 'See my work at today.');
  assert.ok(r.warnings.some((w) => w.reason.includes('rejects links')));
});

test('Upwork title built from the general headline swaps "·" for "|" (Upwork rejects "·")', () => {
  const p = sample();
  p.basics.label = 'IT Support Engineer · MSP Helpdesk · Microsoft 365';
  delete p['x-resumecho'].sites.upwork.headline;
  assert.equal(field(render(p, 'upwork'), 'headline').value, 'IT Support Engineer | MSP Helpdesk | Microsoft 365');
  assert.equal(field(render(p, 'linkedin'), 'headline').value, p.basics.label);
});

test('Upwork title is plain keyboard text: dashes, quotes, arrows and bullets are swapped (live 2026-12-01)', () => {
  const p = sample();
  p.basics.label = 'IT Support – Tier 1 — Lead’s desk → Cloud • M365™';
  delete p['x-resumecho'].sites.upwork.headline;
  assert.equal(field(render(p, 'upwork'), 'headline').value, "IT Support - Tier 1 - Lead's desk -> Cloud | M365");
});

test('Upwork title over 70 characters is flagged, not cut', () => {
  const p = sample();
  p['x-resumecho'].sites.upwork.headline = 'x'.repeat(75);
  const f = field(render(p, 'upwork'), 'headline');
  assert.equal(f.value.length, 75);
  assert.equal(f.over, 5);
});

test('items can be skipped for one site', () => {
  const p = sample();
  p.work[1]['x-sites'] = { upwork: { skip: true } };
  const k = workKey(p.work[1]);
  assert.equal(field(render(p, 'upwork'), `${k}:title`), undefined);
  assert.ok(field(render(p, 'indeed'), `${k}:title`));
});

test('OnlineJobs.ph description carries an EXPERIENCE list, one line per role', () => {
  const p = sample();
  const about = field(render(p, 'onlinejobs'), 'about').value;
  const w = p.work[0];
  assert.match(about, /\nEXPERIENCE\n- /);
  assert.ok(about.includes(`- ${w.position} at ${w.name} (`));
});

test('Upwork City takes a place only: "(remote)" is dropped, "Remote" left out', () => {
  const p = sample();
  p.work[0].location = 'Miami, FL (remote)';
  p.work[1].location = 'Remote';
  const r = render(p, 'upwork');
  assert.equal(field(r, `${workKey(p.work[0])}:location`).value, 'Miami, FL');
  assert.equal(field(r, `${workKey(p.work[1])}:location`), undefined);
  assert.equal(field(render(p, 'indeed'), `${workKey(p.work[1])}:location`).value, 'Remote');
});

test('Indeed and SEEK put the credential URL in the description', () => {
  const p = sample();
  const name = p.certificates[0].name;
  assert.match(field(render(p, 'indeed'), `cert:${name}:description`).value, /Verify: https:/);
  assert.match(field(render(p, 'seek'), `cert:${name}:description`).value, /^Verify: https:/);
});

test('Indeed lists projects as Additional Info bullets', () => {
  assert.match(field(render(sample(), 'indeed'), 'additionalInfo').value, /^Project: Home lab\./);
});

test('diff: never synced, then up to date, then changed', () => {
  const p = sample();
  assert.equal(diff(render(p, 'seek'), null).status, 'never-synced');
  const snap = snapshot(render(p, 'seek'), '2026-11-24T00:00:00Z');
  assert.equal(diff(render(p, 'seek'), snap).status, 'up-to-date');
  p.basics.summary += ' Now learning AZ-104.';
  const d = diff(render(p, 'seek'), snap);
  assert.equal(d.status, 'changed');
  assert.deepEqual(d.changes.map((c) => [c.key, c.kind]), [['about', 'changed']]);
});

test('wordDiff marks the changed words only', () => {
  assert.deepEqual(wordDiff('New Zealand preferred.', 'New Zealand or Australia preferred.'),
    [{ op: ' ', text: 'New Zealand ' }, { op: '+', text: 'or Australia ' }, { op: ' ', text: 'preferred.' }]);
});

test('lineDiff marks added and removed lines', () => {
  assert.deepEqual(lineDiff('a\nb', 'a\nc'), [{ op: ' ', line: 'a' }, { op: '-', line: 'b' }, { op: '+', line: 'c' }]);
});

test('skill finder uses synonyms and longest match', () => {
  assert.deepEqual(findSkills('Azure AD and O365 admin'), ['entra-id', 'm365']);
  assert.deepEqual(findSkills('Jira Service Management'), ['jira-sm']);
  assert.deepEqual(findSkills('Ticket queues within SLAs'), ['ticketing', 'sla']);
});

test('job ad: sections weigh terms, bullets do not switch sections', () => {
  const a = analyzeAd(ad);
  const w = (id) => a.terms.find((t) => t.id === id)?.weight;
  assert.equal(a.title, 'Service Desk Engineer (MSP), Remote');
  assert.equal(w('powershell'), 3); // requirements
  assert.equal(w('it-glue'), 2); // duties
  assert.equal(w('az-104'), 1); // nice to have
  assert.ok(a.unknown.some((u) => u.term === 'SCCM'));
});

test('match: evidence, listed-only, related and missing', () => {
  const m = matchProfile(sample(), analyzeAd(ad));
  const s = (id) => m.terms.find((t) => t.id === id)?.status;
  assert.equal(s('intune'), 'evidence');
  assert.equal(s('exchange-online'), 'listed');
  assert.equal(s('connectwise'), 'missing');
  assert.ok(m.score > 0 && m.score < 100);
});

test('tailoring reorders bullets and keeps master edits flowing', () => {
  const p = sample();
  const m = matchProfile(p, analyzeAd(ad));
  const sug = suggestTailoring(p, m);
  const k = workKey(p.work[0]);
  const t = applyTailoring(p, { order: sug.order, hidden: { [k]: [2] } });
  assert.equal(t.work[0].highlights.length, 2);
  // master edit after tailoring still shows up
  p.work[0].highlights[0] = 'Resolve 45 tickets a week across Microsoft 365, Intune and Windows 11.';
  const t2 = applyTailoring(p, { order: sug.order });
  assert.ok(t2.work[0].highlights.includes(p.work[0].highlights[0]));
  assert.notEqual(p.work[0].highlights, t2.work[0].highlights); // master untouched
});

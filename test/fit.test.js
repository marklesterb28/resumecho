// Site-adaptive tailoring (BRIEF §9): site notes, preferred roles, picking, ordering and
// trimming. The free tier only picks, orders and trims what the user wrote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, renderAll } from '../extension/lib/renderers.js';
import { workKey } from '../extension/lib/profile.js';
import { SITES } from '../extension/lib/sites.js';
import { SITE_NOTES, notesFor } from '../extension/lib/site-notes.js';
import {
  MAX_PREFERRED_ROLES, preferredRoles, roleTerms, relevance, rankBy, fitBullets, fitSentences, newWords,
} from '../extension/lib/fit.js';
import { tokens } from '../extension/lib/text.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const field = (r, key) => r.fields.find((f) => f.key === key);
const withRoles = (p, roles) => { p['x-resumecho'] = { ...(p['x-resumecho'] || {}), preferredRoles: roles }; return p; };

// ---- site notes ---------------------------------------------------------------

test('notes exist for all 7 sites, each pointing at a renderer', () => {
  assert.deepEqual(Object.keys(SITE_NOTES).sort(),
    ['indeed', 'jobsdb', 'jobstreet', 'linkedin', 'onlinejobs', 'seek', 'upwork']);
  for (const [id, n] of Object.entries(SITE_NOTES)) {
    assert.ok(SITES[n.site], `${id} points at site ${n.site}`);
    assert.ok(Array.isArray(n.quirks) && Array.isArray(n.noField), id);
    assert.ok(n.fields && typeof n.fields === 'object', id);
  }
});

test('notes record the known quirks', () => {
  assert.equal(notesFor('indeed').fields['work.description'].format, 'bullets');
  assert.equal(notesFor('onlinejobs').fields.about.format, 'with-experience');
  assert.equal(notesFor('upwork').fields['work.location'].format, 'place-only');
  assert.ok(notesFor('jobstreet').quirks.some((q) => /job title/i.test(q)));
  assert.ok(notesFor('indeed').noField.some((q) => /project/i.test(q)));
});

test('Jobstreet and Jobsdb inherit SEEK and add their own quirks', () => {
  const seek = notesFor('seek');
  const js = notesFor('jobstreet');
  assert.equal(js.site, 'seek');
  assert.deepEqual(js.fields, seek.fields);
  for (const q of seek.quirks) assert.ok(js.quirks.includes(q));
  assert.ok(js.quirks.length > seek.quirks.length);
});

test('site limits come from the notes (one place to change them)', () => {
  assert.equal(SITES.upwork.limits.headline.max, 70);
  assert.equal(SITES.upwork.limits.about.noLinks, true);
  assert.equal(SITES.linkedin.limits['work.description'].max, notesFor('linkedin').fields['work.description'].max);
});

// ---- preferred roles ------------------------------------------------------------

test('preferred roles: at most 3, titles plus own keywords, strings accepted', () => {
  const p = withRoles(sample(), ['Help Desk', { title: 'Systems Administrator', keywords: ['Intune'] }, 'A', 'B']);
  const roles = preferredRoles(p);
  assert.equal(MAX_PREFERRED_ROLES, 3);
  assert.equal(roles.length, 3);
  assert.deepEqual(roles[0], { title: 'Help Desk', keywords: [] });
  assert.deepEqual(roles[1].keywords, ['Intune']);
  assert.deepEqual(preferredRoles(sample()), []);
  assert.deepEqual(preferredRoles(withRoles(sample(), [{ title: '  ' }])), []);
});

test('relevance counts role words and keywords, not filler', () => {
  const terms = roleTerms([{ title: 'Service Desk Analyst', keywords: ['ServiceNow'] }]);
  assert.ok(relevance('Wrote 25 knowledge-base articles in ServiceNow.', terms) > 0);
  assert.ok(relevance('Worked on the service desk.', terms) > 0);
  assert.equal(relevance('Baked bread for the team.', terms), 0);
  assert.equal(relevance('anything', roleTerms([])), 0);
});

// ---- ordering ---------------------------------------------------------------------

test('rankBy keeps the original order on ties (no roles = no change)', () => {
  assert.deepEqual(rankBy(['a', 'b', 'c'], () => 0), ['a', 'b', 'c']);
  assert.deepEqual(rankBy(['a', 'b', 'c'], (x) => (x === 'c' ? 2 : x === 'b' ? 1 : 0)), ['c', 'b', 'a']);
});

test('bullets matching the preferred roles move up', () => {
  const p = withRoles(sample(), [{ title: 'Knowledge Base Writer', keywords: ['ServiceNow'] }]);
  const k = workKey(p.work[0]);
  const desc = field(render(p, 'indeed'), `${k}:description`).value;
  assert.match(desc, /^• Wrote 25 knowledge-base articles in ServiceNow\./);
});

test('with no preferred roles, bullets keep the master order', () => {
  const p = sample();
  const k = workKey(p.work[0]);
  const desc = field(render(p, 'indeed'), `${k}:description`).value;
  assert.match(desc, /^• Resolve 40 tickets/);
});

test('skills matching the preferred roles come first', () => {
  const p = withRoles(sample(), [{ title: 'macOS Technician', keywords: ['Active Directory'] }]);
  const skills = field(render(p, 'upwork'), 'skills').value.split('\n');
  assert.deepEqual(skills.slice(0, 2).sort(), ['Active Directory', 'macOS']);
  assert.equal(skills.length, 8, 'no skill dropped or added');
});

test('OnlineJobs.ph puts the most relevant role first in the description', () => {
  const p = withRoles(sample(), [{ title: 'Service Desk Agent', keywords: ['MFA', 'password resets'] }]);
  const about = field(render(p, 'onlinejobs'), 'about').value;
  const exp = about.split('EXPERIENCE\n')[1];
  assert.match(exp, /^- Service Desk Agent at Contoso Retail/);
});

// ---- trimming -----------------------------------------------------------------------

test('fitBullets drops the least relevant whole bullets until it fits', () => {
  const r = fitBullets({ lead: ['Lead.'], bullets: ['Most relevant one.', 'Second.', 'Third, least.'], mark: '• ', max: 40 });
  assert.equal(r.text, 'Lead.\n• Most relevant one.\n• Second.');
  assert.deepEqual(r.dropped, ['Third, least.']);
  assert.ok(r.text.length <= 40);
});

test('fitBullets never cuts inside a bullet, and reports when it still cannot fit', () => {
  const r = fitBullets({ lead: [], bullets: ['x'.repeat(50)], mark: '- ', max: 20 });
  assert.equal(r.text, '- ' + 'x'.repeat(50));
  assert.deepEqual(r.dropped, []);
  assert.equal(r.fits, false);
});

test('fitSentences drops whole sentences from the end', () => {
  const r = fitSentences('One two. Three four. Five six.', 20);
  assert.equal(r.text, 'One two. Three four.');
  assert.deepEqual(r.dropped, ['Five six.']);
});

test('an over-long work description is trimmed to the site limit, with a warning', () => {
  const p = sample();
  p.work[0].highlights.push(...Array.from({ length: 30 }, (_, i) => `Extra bullet number ${i} about routine work that fills space.`));
  const r = render(p, 'linkedin');
  const f = field(r, `${workKey(p.work[0])}:description`);
  assert.ok(f.value.length <= 2000, `got ${f.value.length}`);
  assert.equal(f.over, undefined);
  assert.ok(r.warnings.some((w) => /left out \d+ bullet/i.test(w.reason)));
  assert.match(f.value, /Resolve 40 tickets/);
});

test('trimming drops the bullets least relevant to the preferred roles', () => {
  const p = withRoles(sample(), [{ title: 'Onboarding Specialist', keywords: ['onboarding'] }]);
  p.work[0].highlights.push(...Array.from({ length: 30 }, (_, i) => `Extra bullet number ${i} about routine work that fills space.`));
  p.work[0].highlights.push('Ran onboarding for every new hire.');
  const desc = field(render(p, 'linkedin'), `${workKey(p.work[0])}:description`).value;
  assert.match(desc, /Ran onboarding for every new hire\./);
  assert.match(desc, /onboarding and offboarding/);
});

test('an over-long summary loses whole sentences from the end', () => {
  const p = sample();
  p['x-resumecho'].sites.upwork.summary = Array.from({ length: 300 }, (_, i) => `Sentence ${i} is here.`).join(' ');
  const f = field(render(p, 'upwork'), 'about');
  assert.ok(f.value.length <= 5000);
  assert.match(f.value, /\.$/);
  assert.match(f.value, /^Sentence 0 is here\./);
});

test('one-line fields (titles, headlines) are flagged, never cut', () => {
  const p = sample();
  p['x-resumecho'].sites.upwork.headline = 'x'.repeat(75);
  assert.equal(field(render(p, 'upwork'), 'headline').over, 5);
});

// ---- never invent ---------------------------------------------------------------------

// Words the renderers add themselves: labels, joiners, months.
const TEMPLATE_WORDS = 'experience projects project certifications certification education at to present verify credential id client jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');

test('never invent: every word in every site output comes from the profile or a template label', () => {
  const p = withRoles(sample(), [{ title: 'Systems Administrator', keywords: ['Kubernetes', 'Intune'] }, 'Cloud Engineer']);
  p.work[0].highlights.push(...Array.from({ length: 40 }, (_, i) => `Extra bullet ${i} about routine work.`));
  const allowed = new Set([...tokens(JSON.stringify({ ...p, 'x-resumecho': { ...p['x-resumecho'], preferredRoles: [] } })), ...TEMPLATE_WORDS]);
  for (const [site, r] of Object.entries(renderAll(p))) {
    for (const f of r.fields) {
      const extra = tokens(f.value).filter((t) => !allowed.has(t) && !/^[\d–-]+$/.test(t));
      assert.deepEqual(extra, [], `${site} ${f.key}`);
    }
  }
});

test('never invent: preferred-role words and keywords never leak into the output', () => {
  const p = withRoles(sample(), [{ title: 'Kubernetes Platform Engineer', keywords: ['Terraform'] }]);
  for (const r of Object.values(renderAll(p))) {
    for (const f of r.fields) assert.doesNotMatch(f.value, /Kubernetes|Terraform|Platform/, f.key);
  }
});

test('newWords spots words a rewrite added (the check for the Pro rewording seam)', () => {
  const p = sample();
  assert.deepEqual(newWords('Resolve 40 tickets a week.', p), []);
  assert.deepEqual(newWords('Resolve 400 tickets with Kubernetes.', p), ['400', 'kubernetes']);
});

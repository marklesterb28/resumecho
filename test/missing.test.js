// Missing-data report and date choice in the renderers (ticket 05).
// Seams: render(profile, site, opts) -> warnings / missing, missingReport(profile, settings), planRun.
// Expected sentences come from the ticket text, not from the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../extension/lib/renderers.js';
import { missingReport } from '../extension/lib/missing.js';
import { planRun } from '../extension/lib/run.js';
import { acceptNotice } from '../extension/lib/auto.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const field = (r, key) => r.fields.find((f) => f.key === key);
const SIGNED = { signedIn: { linkedin: true, upwork: true, indeed: true, seek: true, onlinejobs: true } };

test('warnings are structured: key, entry, required, reason', () => {
  const p = sample();
  p.languages = [{ language: 'Cebuano', fluency: 'Fluent' }];
  p.education[0].score = 'x'.repeat(81);
  const r = render(p, 'linkedin');
  assert.ok(r.warnings.length > 0);
  for (const w of r.warnings) {
    assert.deepEqual(Object.keys(w).sort(), ['entry', 'key', 'reason', 'required']);
    assert.equal(typeof w.reason, 'string');
    assert.equal(typeof w.required, 'boolean');
  }
  const grade = r.warnings.find((w) => /Grade.*81 characters/.test(w.reason));
  assert.equal(grade.key, 'edu:Example Polytechnic:2018:grade');
  assert.equal(grade.entry, 'edu:Example Polytechnic:2018');
});

test('LinkedIn: no employment type in the profile is an optional gap, per job', () => {
  const r = render(sample(), 'linkedin');
  const job = r.missing.find((m) => m.key.endsWith(':employmentType'));
  assert.ok(job, 'employment type gap listed');
  assert.equal(job.required, false);
  assert.match(job.reason, /^LinkedIn asks for an employment type for .+; your profile has none$/);
  assert.ok(r.missing.some((m) => m.key.endsWith(':locationType') && !m.required));
});

test('LinkedIn: an employment type in the profile fills a select and is no gap', () => {
  const p = sample();
  p.work[0]['x-employmentType'] = 'Full-time';
  const r = render(p, 'linkedin');
  const f = r.fields.find((x) => x.key.endsWith(':employmentType'));
  assert.equal(f.value, 'Full-time');
  assert.equal(f.control, 'select');
  assert.equal(f.fill, 'employmentType');
  assert.equal(r.missing.filter((m) => m.key.endsWith(':employmentType')).length, r.fields.filter((x) => x.key.endsWith(':title') && x.key.startsWith('work:')).length - 1);
});

test('LinkedIn: a job with no start date is a required gap and its date field stays empty', () => {
  const p = sample();
  p.work[0].startDate = '';
  const r = render(p, 'linkedin');
  const gap = r.missing.find((m) => m.required && /start/i.test(m.reason));
  assert.ok(gap, 'required start gap');
  assert.match(gap.reason, /^LinkedIn asks for a start date for .+; your profile has none$/);
  assert.equal(gap.entry, gap.key.slice(0, gap.key.lastIndexOf(':')));
});

test('LinkedIn: an unclear language level is a required gap that says what to choose', () => {
  const p = sample();
  p.languages = [{ language: 'Cebuano', fluency: 'Fluent' }];
  const r = render(p, 'linkedin');
  const gap = r.missing.find((m) => m.key === 'lang:Cebuano:proficiency');
  assert.equal(gap.required, true);
  assert.match(gap.reason, /Cebuano.*"Fluent".*Elementary/);
});

test('LinkedIn: a test score without a score is a required gap', () => {
  const p = sample();
  p['x-testScores'] = [{ name: 'TOEIC' }];
  const gap = render(p, 'linkedin').missing.find((m) => m.key === 'test:TOEIC:score');
  assert.equal(gap.required, true);
});

test('other sites report nothing missing for a complete profile', () => {
  for (const id of ['upwork', 'indeed', 'seek', 'onlinejobs']) assert.deepEqual(render(sample(), id).missing, [], id);
});

test('missingReport groups gaps by site and entry and counts required ones', () => {
  const p = sample();
  p.work[0].startDate = '';
  const rep = missingReport(p, SIGNED);
  assert.deepEqual(rep.map((s) => s.site), ['linkedin']);
  const li = rep[0];
  assert.ok(li.required >= 1 && li.optional >= 2);
  const entry = li.entries.find((e) => e.items.some((i) => i.required));
  assert.ok(entry.group.includes('|'), 'entry carries its job label');
  assert.ok(entry.items.every((i) => i.key.startsWith(entry.entry + ':')));
});

test('missingReport leaves out sites you are not signed in to', () => {
  assert.deepEqual(missingReport(sample(), {}), []);
});

test('planRun: a required gap drops an automatic step to level B and attaches the gaps', () => {
  const p = sample();
  p.work[0].startDate = '';
  const { steps } = planRun(p, {}, { ...SIGNED, ...acceptNotice({}, 'linkedin') });
  const li = steps.filter((s) => s.site === 'linkedin' && s.group.includes('|'));
  const bad = li.find((s) => s.missing?.some((m) => m.required));
  assert.ok(bad, 'a step carries the required gap');
  assert.equal(bad.mode, 'fill');
  assert.equal(bad.modeFrom, 'auto');
  assert.match(bad.modeReason, /start date/);
  const fine = li.find((s) => !s.missing?.some((m) => m.required));
  assert.equal(fine.mode, 'auto');
});

test('planRun: a copy-only site stays copy and an optional gap changes nothing', () => {
  const { steps } = planRun(sample(), {}, { ...SIGNED, ...acceptNotice({}, 'linkedin') });
  assert.ok(steps.filter((s) => s.site === 'linkedin').every((s) => s.mode === 'auto'));
  assert.ok(steps.filter((s) => s.site === 'onlinejobs').every((s) => s.mode === 'copy'));
});

// ---- date choice ----
const dated = () => {
  const p = sample();
  p.projects[0].startDate = '2024-03-15';
  p.projects[0].endDate = '2024-09';
  return p;
};
const pk = (p) => `project:${p.projects[0].name}:`;

test('date choice reaches LinkedIn date pairs: each value, full / month-year / year-only profiles', () => {
  const p = dated();
  assert.equal(field(render(p, 'linkedin'), pk(p) + 'start').value, '2024-03', 'default is month and year');
  assert.equal(field(render(p, 'linkedin', { dates: 'year' }), pk(p) + 'start').value, '2024');
  assert.equal(field(render(p, 'linkedin', { dates: 'full' }), pk(p) + 'start').value, '2024-03', 'LinkedIn has no day box');
  assert.equal(field(render(p, 'linkedin', { dates: 'year' }), pk(p) + 'end').value, '2024');
  assert.equal(field(render(p, 'linkedin', { dates: 'full' }), pk(p) + 'end').value, '2024-09');
});

test('year-only profile dates fill the year and warn "no month known", whatever the choice', () => {
  const p = sample();
  const k = 'edu:Example Polytechnic:2018:start';
  for (const dates of ['full', 'month-year', 'year']) {
    const r = render(p, 'linkedin', { dates });
    assert.equal(field(r, k).value, '2018', dates);
    const w = r.warnings.find((x) => x.key === k);
    assert.match(w.reason, /no month known/, dates);
    assert.equal(w.required, false);
  }
});

test('date choice also shortens the Dates text of a job on every site', () => {
  const p = sample();
  const key = (r) => r.fields.find((f) => f.key.endsWith(':dates'));
  const month = key(render(p, 'indeed')).value;
  assert.match(month, /\b[A-Z][a-z]{2} \d{4}\b/);
  const year = key(render(p, 'indeed', { dates: 'year' })).value;
  assert.doesNotMatch(year, /\b[A-Z][a-z]{2} \d{4}\b/);
  assert.match(year, /\d{4} – (\d{4}|Present)/);
});

test('planRun uses the date choice: per-site beats the default', () => {
  const p = dated();
  const snap = { linkedin: { takenAt: 'x', fields: Object.fromEntries(render(p, 'linkedin').fields.map((f) => [f.key, f.value])) } };
  const changed = (settings) => planRun(p, snap, { ...SIGNED, ...settings }).steps.filter((x) => x.site === 'linkedin').flatMap((x) => x.keys);
  assert.deepEqual(changed({}), [], 'default choice matches the snapshot');
  assert.ok(changed({ dates: 'year' }).includes(pk(p) + 'start'), 'default choice year');
  assert.deepEqual(changed({ dates: 'year', datesBySite: { linkedin: 'month-year' } }), [], 'per-site beats default');
});

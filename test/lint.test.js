// Every linter rule gets a bad example (must flag) and a good example (must not).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lint, RULES } from '../extension/lib/lint.js';

const base = (highlights, extra = {}) => ({
  basics: { name: 'Test', email: 'test@example.com', summary: 'Support analyst.' },
  work: [{ name: 'Co', position: 'Analyst', startDate: '2020-01', endDate: '2021-01', highlights, ...extra }],
});
const ids = (p) => lint(p).map((f) => f.rule);

const CASES = {
  'weak-verb': [base(['Responsible for the ticket queue.']), base(['Cleared the ticket queue daily, 40 tickets.'])],
  'no-number': [base(['Managed Microsoft 365 users.', 'Supported Windows 11 laptops.']), base(['Managed 300 Microsoft 365 users.', 'Supported laptops.'])],
  pronoun: [base(['I fixed my team\'s laptops, 20 a week.']), base(['Fixed 20 team laptops a week.'])],
  buzzword: [base(['Results-driven team player, 5 years.']), base(['Cut repeat tickets 30% with 25 KB articles.'])],
  'long-bullet': [base(['x'.repeat(230) + ' 1']), base(['Short bullet 1.'])],
  'date-order': [base(['Did 1 thing.'], { startDate: '2022-01', endDate: '2021-01' }), base(['Did 1 thing.'])],
  tense: [base(['Manage 40 tickets a week.']), base(['Managed 40 tickets a week.'])],
  duplicate: [{ ...base(['Kept notes, 1.']), work: [...base(['Kept notes, 1.']).work, ...base(['Kept notes, 1.']).work] }, base(['Kept notes, 1.'])],
  contact: [{ ...base(['Did 1.']), basics: { name: 'T', summary: 'x' } }, base(['Did 1.'])],
};

test('every rule has a test case', () => {
  const untested = RULES.map((r) => r.id).filter((id) => !CASES[id] && !['long-summary', 'date-format', 'ats-heading'].includes(id));
  assert.deepEqual(untested, []);
});

for (const [rule, [bad, good]] of Object.entries(CASES)) {
  test(`${rule}: flags the bad example`, () => assert.ok(ids(bad).includes(rule), JSON.stringify(lint(bad))));
  test(`${rule}: passes the good example`, () => assert.ok(!ids(good).includes(rule), JSON.stringify(lint(good))));
}

test('long-summary', () => {
  const p = base(['Did 1.']);
  p.basics.summary = 'One. Two. Three. Four. Five. Six.';
  assert.ok(ids(p).includes('long-summary'));
});

test('date-format: one finding per role with year-only dates', () => {
  const p = base(['Did 1.']);
  p.work.push({ name: 'B', position: 'Rider', startDate: '2020', endDate: '2021', highlights: ['Did 2.'] });
  assert.equal(lint(p).filter((f) => f.rule === 'date-format').length, 1);
});

test('ats-heading', () => {
  const p = base(['Did 1.']);
  p['x-resumecho'] = { headings: { work: 'My Journey' } };
  assert.ok(ids(p).includes('ats-heading'));
});

test('muted rules are skipped', () => {
  assert.ok(!lint(base(['Responsible for X, 1.']), { muted: ['weak-verb'] }).some((f) => f.rule === 'weak-verb'));
});

test('findings carry why and fix', () => {
  for (const f of lint(base(['Responsible for my stuff.']))) { assert.ok(f.why); assert.ok(f.fix); }
});

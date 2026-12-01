import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, addApplication, toCSV } from '../extension/lib/applications.js';
import { parseCSV, suggestMapping, parseDate, buildPreview, applyImport } from '../extension/lib/applications-import.js';

const T0 = Date.parse('2026-12-01T10:00:00Z');

test('parseCSV handles quotes, newlines in cells, BOM, CRLF, semicolons', () => {
  assert.deepEqual(parseCSV('﻿a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",z\r\n'),
    [['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', 'z']]);
  assert.deepEqual(parseCSV('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCSV('a\tb\n1\t\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(parseCSV(''), []);
});

test('suggestMapping recognises export headers and generic ones, each field once', () => {
  assert.deepEqual(suggestMapping(['title', 'company', 'site', 'url', 'status', 'savedAt', 'appliedAt', 'followUpAt', 'notes']),
    ['title', 'company', 'site', 'url', 'status', 'savedAt', 'appliedAt', 'followUpAt', 'notes']);
  assert.deepEqual(suggestMapping(['Position', 'Employer', 'Link', 'Stage', 'Date Applied', 'Foo', 'Role']),
    ['title', 'company', 'url', 'status', 'appliedAt', '', '']);
});

test('parseDate: ISO, slashes, blank, garbage', () => {
  const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
  assert.equal(parseDate('2026-12-01'), noon(2026, 12, 1));
  assert.equal(parseDate('12/01/2026'), noon(2026, 12, 1));
  assert.equal(parseDate('25/12/2026'), noon(2026, 12, 25));
  assert.equal(parseDate(''), undefined);
  assert.ok(Number.isNaN(parseDate('2026-02-31')));
  assert.ok(Number.isNaN(parseDate('soon')));
});

test('buildPreview flags bad rows, odd values and duplicates', () => {
  const existing = addApplication(emptyState(), { title: 'Dev', company: 'Acme', url: 'https://a.test/1' }, T0).state.items;
  const rows = [
    ['Dev', 'ACME', '', 'Applied', '2026-11-30'],              // duplicate of saved (title+company)
    ['', '', 'x', 'saved', ''],                                 // error: nothing to name it by
    ['Ops', 'Beta', 'ftp://x', 'interviewing', 'nope'],         // warnings: link, date; status maps
    ['Ops', 'Beta', '', 'wat', ''],                             // duplicate of row above; unknown status
    ['QA', 'Gamma', 'https://a.test/1', '', ''],                // duplicate by link
  ];
  const p = buildPreview(rows, ['title', 'company', 'url', 'status', 'appliedAt'], existing);
  assert.equal(p[0].duplicate, true); assert.equal(p[0].include, false);
  assert.match(p[1].errors[0], /title or company/); assert.equal(p[1].include, false);
  assert.equal(p[2].fields.status, 'interview'); assert.equal(p[2].warnings.length, 2); assert.equal(p[2].include, true);
  assert.equal(p[2].fields.url, undefined);
  assert.equal(p[3].duplicate, true); assert.match(p[3].warnings[0], /Unknown status/);
  assert.equal(p[4].duplicate, true);
  assert.deepEqual(p.map((r) => r.line), [2, 3, 4, 5, 6]);
});

test('applyImport adds only kept rows and respects the include switch', () => {
  const p = buildPreview([['A', 'X'], ['B', 'Y'], ['', '']], ['title', 'company']);
  p[1].include = false;
  const { state, added } = applyImport(emptyState(), p, T0);
  assert.equal(added, 1);
  assert.equal(state.items[0].title, 'A');
  assert.equal(state.items[0].status, 'saved');
  assert.equal(state.items[0].savedAt, T0);
  p[1].duplicate = true; p[1].include = true;   // user ticks a duplicate on
  assert.equal(applyImport(state, p, T0).state.items.length, 3);
});

test('export then import round-trips, keeping dates, status and awkward cells', () => {
  let s = emptyState();
  s = addApplication(s, { title: '=SUM(1)', company: 'Acme, Inc', site: 'LinkedIn', url: 'https://a.test/x', status: 'interview', appliedAt: T0, followUpAt: T0 + 86400000, notes: 'line1\nline "2"' }, T0).state;
  const [head, ...body] = parseCSV(toCSV(s.items));
  const p = buildPreview(body, suggestMapping(head));
  assert.equal(p[0].errors.length + p[0].warnings.length, 0);
  const { state } = applyImport(emptyState(), p, T0 + 5);
  const [a] = state.items; const [b] = s.items;
  for (const k of ['title', 'company', 'site', 'url', 'status', 'notes']) assert.equal(a[k], b[k], k);
  const d = (ms) => new Date(ms).toISOString().slice(0, 10);
  assert.equal(d(a.appliedAt), d(b.appliedAt));
  assert.equal(d(a.followUpAt), d(b.followUpAt));
  assert.equal(d(a.savedAt), d(b.savedAt));
});

test('import is capped', () => {
  const rows = Array.from({ length: 2500 }, (_, i) => [`T${i}`]);
  assert.equal(buildPreview(rows, ['title']).length, 2000);
});

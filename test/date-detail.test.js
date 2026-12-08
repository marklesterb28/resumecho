// Date detail toggle (ticket 05). Seam: dateDetail(iso, choice, form) in extension/lib/date-detail.js.
// Expected values come from BRIEF §3 "Date detail toggle", not from the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateDetail, DATE_CHOICES, DEFAULT_DATE_CHOICE } from '../extension/lib/date-detail.js';

const FULL = '2021-10-15', MONTH = '2021-10', YEAR = '2021';

test('default is month and year, and there are three choices', () => {
  assert.equal(DEFAULT_DATE_CHOICE, 'month-year');
  assert.deepEqual(DATE_CHOICES.map((c) => c.id), ['full', 'month-year', 'year']);
});

test('full date profile: each choice, on a form that has a day', () => {
  assert.deepEqual(dateDetail(FULL, 'full', 'full'), { value: '2021-10-15', warning: '' });
  assert.deepEqual(dateDetail(FULL, 'month-year', 'full'), { value: '2021-10', warning: '' });
  assert.deepEqual(dateDetail(FULL, 'year', 'full'), { value: '2021', warning: '' });
});

test('full date falls back to month and year on a month-and-year form (LinkedIn)', () => {
  assert.equal(dateDetail(FULL, 'full', 'month-year').value, '2021-10');
});

test('month-year profile: the toggle only reduces', () => {
  assert.equal(dateDetail(MONTH, 'full', 'full').value, '2021-10');
  assert.equal(dateDetail(MONTH, 'month-year', 'month-year').value, '2021-10');
  assert.equal(dateDetail(MONTH, 'year', 'month-year').value, '2021');
  assert.equal(dateDetail(MONTH, 'full', 'full').warning, '');
});

test('year-only profile: fills the year and warns, whatever the toggle says', () => {
  for (const choice of ['full', 'month-year', 'year']) {
    const r = dateDetail(YEAR, choice, 'month-year');
    assert.equal(r.value, '2021');
    assert.equal(r.warning, 'no month known', choice);
  }
});

test('no date gives nothing and no warning', () => {
  assert.deepEqual(dateDetail('', 'month-year', 'month-year'), { value: '', warning: '' });
  assert.deepEqual(dateDetail(undefined, 'year', 'full'), { value: '', warning: '' });
});

test('an unknown choice behaves as the default', () => {
  assert.equal(dateDetail(FULL, 'bogus', 'full').value, '2021-10');
});

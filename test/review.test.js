import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findInOriginal } from '../extension/review.js';
import { parseResumeText } from '../extension/lib/import/parse-text.js';

test('findInOriginal: searching from an anchor finds a shared year in the right job', () => {
  const text = 'Helpdesk Engineer  2025\nMSP Engineer  2025';
  assert.equal(findInOriginal(text, '2025').start, text.indexOf('2025'));
  assert.equal(findInOriginal(text, '2025', text.indexOf('MSP')).start, text.lastIndexOf('2025'));
  assert.equal(findInOriginal(text, 'nothing here'), null);
});

test('import: a one-year role with a two-part location is not flagged', () => {
  const r = parseResumeText('Jane Doe\n\nEXPERIENCE\nMSP Engineer | Example Co | Miami, FL | remote   2025\n- Fixed things.\n');
  const w = r.profile.work[0];
  assert.equal(w.startDate, '2025');
  assert.equal(w.endDate, '2025');
  assert.equal(w.location, 'Miami, FL, remote');
  assert.equal(r.confidence['work.0.location'], undefined);
  assert.equal(r.confidence['work.0.endDate'], undefined);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapFix } from '../extension/lib/gap-fix.js';
import { render } from '../extension/lib/renderers.js';

const profile = () => ({
  basics: { name: 'Sample Person' },
  work: [{ name: 'Acme', position: 'Clerk', startDate: '2019-03' }],
  certificates: [{ name: 'First Aid' }],
  languages: [{ language: 'Tagalog', fluency: 'Native speaker' }, { language: 'French', fluency: 'Okay' }],
});

test('every fixable LinkedIn gap resolves to an in-place fix', () => {
  const p = profile();
  const { missing } = render(p, 'linkedin', {});
  const fixable = missing.map((g) => ({ g, fix: gapFix(p, g) })).filter((x) => x.fix);
  assert.ok(fixable.length >= 4, 'employment type, location type, issuer, issue date, proficiency');
});

test('a fix writes only on apply and suggestions come with a reason', () => {
  const p = profile();
  const g = render(p, 'linkedin', {}).missing.find((x) => x.key.endsWith(':issuer'));
  const fix = gapFix(p, g);
  assert.equal(p.certificates[0].issuer, undefined);
  fix.apply('Red Cross');
  assert.equal(p.certificates[0].issuer, 'Red Cross');
  assert.ok(!render(p, 'linkedin', {}).missing.some((x) => x.key.endsWith(':issuer')));

  const lang = render(p, 'linkedin', {}).missing.find((x) => x.key === 'lang:Tagalog:proficiency');
  const lf = gapFix(p, lang);
  assert.equal(lf.suggestion, 'Native or bilingual');
  assert.ok(lf.suggestionWhy);
  assert.equal(p.languages[0].fluency, 'Native speaker', 'nothing written before apply');
});

test('no suggestion is invented when none is likely', () => {
  const p = profile();
  const g = render(p, 'linkedin', {}).missing.find((x) => x.key === 'lang:French:proficiency');
  assert.equal(gapFix(p, g).suggestion, undefined);
});

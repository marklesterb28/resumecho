import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listThemes } from '../extension/lib/themes/index.js';
import { atsCheck, visibleText } from '../extension/lib/themes/ats.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const full = () => {
  const p = sample();
  p.basics.phone = '+1 555 0100';
  p.basics.image = 'https://example.com/me.png';
  p.basics.profiles = [{ network: 'LinkedIn', url: 'https://linkedin.com/in/alex' }, { network: 'GitHub', url: 'https://github.com/alex' }];
  p.work.forEach((w) => { w.url = 'https://example.com'; w.summary = w.summary || 'Role summary.'; });
  p.projects = p.projects?.length ? p.projects : [{ name: 'P', description: 'D', url: 'https://example.com' }];
  p.certificates = p.certificates?.length ? p.certificates : [{ name: 'AZ-900', issuer: 'Microsoft', date: '2024-01' }];
  p.languages = p.languages?.length ? p.languages : [{ language: 'English', fluency: 'Native' }];
  return p;
};

for (const t of listThemes()) {
  test(`${t.id}: passes the ATS gate (sample)`, () => {
    const r = atsCheck(t.render(sample()));
    assert.deepEqual(r.issues, []);
    assert.equal(r.ok, true);
  });
  test(`${t.id}: passes the ATS gate (every section filled, options set)`, () => {
    for (const opts of [undefined, { accent: '#7a1f1f', font: 'mono', pageSize: 'a4' }]) {
      const r = atsCheck(t.render(full(), opts));
      assert.deepEqual(r.issues, []);
    }
  });
}

test('bad HTML fails with clear messages', () => {
  const bad = '<style>.rc-resume{column-count:2;background:url(https://x.test/a.png)}</style>' +
    '<div class="rc-resume"><h2>My Journey</h2><table><tr><td>a</td></tr></table><img src="https://x.test/a.png"></div>';
  const r = atsCheck(bad);
  assert.equal(r.ok, false);
  const all = r.issues.join('\n');
  assert.match(all, /<table>/);
  assert.match(all, /<img>/);
  assert.match(all, /remote resource/);
  assert.match(all, /single column/);
  assert.match(all, /Unusual section heading "My Journey"/);
});

test('pseudo-element text and glyph bullets fail; empty content and URL text pass', () => {
  assert.equal(atsCheck('<style>.rc-resume li::before{content:"•"}</style><p>x</p>').ok, false);
  assert.equal(atsCheck('<p>• item</p>').ok, false);
  assert.equal(atsCheck('<style>.rc-resume a::after{content:""}</style><p>see https://example.com</p>').ok, true);
});

test('visibleText drops style and tags and decodes entities', () => {
  assert.equal(visibleText('<style>a{}</style><p>A &amp; <b>B</b></p>'), 'A & B');
});

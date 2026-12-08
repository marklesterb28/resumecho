import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listThemes, getTheme } from '../extension/lib/themes/index.js';
import { render } from '../extension/lib/themes/plain.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));

test('registry lists and gets themes', () => {
  const ids = listThemes().map((t) => t.id);
  assert.ok(ids.includes('plain'));
  assert.equal(getTheme('plain').render, render);
  assert.equal(getTheme('nope'), null);
  for (const t of listThemes()) assert.ok(t.id && t.name && typeof t.render === 'function');
});

test('plain output is ATS-safe and self-contained', () => {
  const html = render(sample());
  assert.doesNotMatch(html, /<(table|img|script|iframe|link|object)\b/i);
  assert.doesNotMatch(html, /\b(src|href)\s*=/i);
  assert.doesNotMatch(html, /url\(|@import/i);
  assert.match(html, /<style>/);
  assert.match(html, /class="rc-resume"/);
  for (const h of ['Summary', 'Experience', 'Skills', 'Education']) assert.match(html, new RegExp(`<h2>${h}</h2>`));
  assert.match(html, /<h1>Alex Rivera<\/h1>/);
});

test('every CSS rule is scoped to .rc-resume', () => {
  const css = render(sample()).match(/<style>([\s\S]*?)<\/style>/)[1];
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
  assert.ok(selectors.length > 3);
  for (const sel of selectors.join(',').split(',')) assert.match(sel.trim(), /^\.rc-resume\b/, sel);
});

test('HTML in profile fields is escaped', () => {
  const p = sample();
  p.basics.name = '<script>alert(1)</script>';
  p.basics.summary = 'a <b onclick="x()">bold</b> & "quoted"';
  p.work[0].highlights = ['<img src=x onerror=y>'];
  const html = render(p);
  assert.doesNotMatch(html, /<script>alert|<b onclick|<img/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&amp; &quot;quoted&quot;/);
});

test('empty profile does not throw and omits empty sections', () => {
  const html = render({});
  assert.doesNotMatch(html, /<h2>/);
  assert.doesNotMatch(html, /undefined|null/);
});

test('sample profile snapshot of structure', () => {
  const html = render(sample());
  const body = html.replace(/<style>[\s\S]*?<\/style>/, '');
  const headings = [...body.matchAll(/<h([123])>(.*?)<\/h\1>/g)].map((m) => `h${m[1]} ${m[2]}`);
  assert.deepEqual(headings.slice(0, 5), [
    'h1 Alex Rivera',
    'h2 Summary',
    'h2 Experience',
    'h3 IT Support Analyst, Example Health (contracted through Sample MSP)',
    'h3 Service Desk Agent, Contoso Retail',
  ]);
  assert.match(body, /<p class="meta">Mar 2023 – Present · Remote<\/p>/);
  assert.match(body, /<li>Resolve 40 tickets a week across Microsoft 365, Intune and Windows 11\.<\/li>/);
  assert.match(body, /alex\.rivera@example\.com · https:\/\/example\.com · https:\/\/www\.linkedin\.com\/in\/alex-rivera-example · Auckland, NZ/);
});

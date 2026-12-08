import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listThemes } from '../extension/lib/themes/index.js';
import { FONTS, ACCENTS } from '../extension/lib/builder.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const STANDARD = ['Summary', 'Experience', 'Projects', 'Skills', 'Certifications', 'Education', 'Languages'];
const textOf = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

test('registry has plain, compact, serif, terminal', () => {
  assert.deepEqual(listThemes().map((t) => t.id), ['plain', 'compact', 'serif', 'terminal']);
});

for (const t of listThemes()) {
  test(`${t.id}: ATS-safe and self-contained`, () => {
    const html = t.render(sample());
    assert.doesNotMatch(html, /<(table|img|script|iframe|link|object|svg|canvas)\b/i);
    assert.doesNotMatch(html, /\b(src|href)\s*=/i);
    assert.doesNotMatch(html, /url\(|@import|@font-face|https?:\/\/[^<]*\{/i);
    assert.match(html, /class="rc-resume"/);
    assert.match(html, /<h1>Alex Rivera<\/h1>/);
    // single column: no multi-column or grid/float layout in the CSS
    const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.doesNotMatch(css, /column-count|columns:|display:\s*(grid|flex|table)|float:|position:\s*(absolute|fixed)/);
  });

  test(`${t.id}: only standard section headings (ats-break)`, () => {
    const html = t.render(sample());
    const h2s = [...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1]);
    assert.ok(h2s.length >= 4);
    for (const h of h2s) assert.ok(STANDARD.includes(h), h);
  });

  test(`${t.id}: text layer is the profile text, in reading order`, () => {
    const txt = textOf(t.render(sample()));
    const at = (s) => { const i = txt.indexOf(s); assert.ok(i >= 0, s); return i; };
    assert.ok(at('Summary') < at('Experience') && at('Experience') < at('Skills') && at('Skills') < at('Education'));
    assert.match(txt, /Resolve 40 tickets a week across Microsoft 365, Intune and Windows 11\./);
    assert.doesNotMatch(txt, /[•▪■□◆►]/); // no special bullet glyphs in the text
  });

  test(`${t.id}: every CSS rule scoped to .rc-resume`, () => {
    const css = t.render(sample(), { accent: '#7a1f1f', font: 'mono' }).match(/<style>([\s\S]*?)<\/style>/)[1];
    const sels = css.split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
    assert.ok(sels.length > 5);
    for (const s of sels.join(',').split(',')) assert.match(s.trim(), /^\.rc-resume\b/, s);
  });

  test(`${t.id}: escapes HTML`, () => {
    const p = sample();
    p.basics.name = '<script>alert(1)</script>';
    p.basics.summary = 'a <b onclick="x()">bold</b> & "quoted"';
    p.work[0].highlights = ['<img src=x onerror=y>'];
    const html = t.render(p);
    assert.doesNotMatch(html, /<script>alert|<b onclick|<img/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /&amp; &quot;quoted&quot;/);
  });

  test(`${t.id}: empty profile is safe`, () => {
    const html = t.render({});
    assert.doesNotMatch(html, /<h2>|undefined|null/);
  });

  test(`${t.id}: honours accent, font and page size`, () => {
    const html = t.render(sample(), { accent: '#7a1f1f', font: 'mono', pageSize: 'a4' });
    assert.ok(html.includes('#7a1f1f') || t.id === 'plain'); // plain ignores accent
    assert.ok(html.includes(FONTS.mono.stack) || t.id === 'plain');
    if (t.id !== 'plain') assert.match(html, /data-page="a4"/);
  });

  test(`${t.id}: low-contrast accent is darkened, bad input falls back`, () => {
    if (t.id === 'plain') return;
    const light = t.render(sample(), { accent: '#cccccc' });
    assert.ok(!light.includes('#cccccc'));
    assert.doesNotMatch(t.render(sample(), { accent: 'red;}</style>', font: 'x', pageSize: 'q' }), /red;\}|undefined/);
    assert.ok(ACCENTS.every((a) => t.render(sample(), { accent: a }).includes(a)));
  });
}

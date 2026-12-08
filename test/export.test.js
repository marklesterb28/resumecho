import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toMarkdown, toPlainText } from '../extension/lib/export.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const MD_HEADS = ['Summary', 'Experience', 'Projects', 'Skills', 'Certifications', 'Education', 'Languages'];
const heads = (md) => [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
const capsHeads = (txt) => txt.split('\n').filter((l) => /^[A-Z][A-Z ]+$/.test(l) && l !== l.toLowerCase());

test('markdown: name, contact, every standard section in default order', () => {
  const md = toMarkdown(sample());
  assert.match(md, /^# Alex Rivera\n/);
  assert.match(md, /alex\.rivera@example\.com/);
  assert.match(md, /linkedin\.com\/in\/alex-rivera-example/);
  assert.deepEqual(heads(md), MD_HEADS);
  assert.match(md, /### IT Support Analyst, Example Health/);
  assert.match(md, /^- Resolve 40 tickets a week/m);
  assert.match(md, /Mar 2023 – Present/);
  assert.doesNotMatch(md, /<(?!https?:)[^>]*>/);
  assert.ok(md.endsWith('\n') && !md.endsWith('\n\n'));
});

test('plain text: caps headings, dash bullets, ASCII punctuation, no markdown', () => {
  const t = toPlainText(sample());
  assert.match(t, /^ALEX RIVERA\n/);
  assert.deepEqual(capsHeads(t).filter((h) => h !== 'ALEX RIVERA'),
    ['SUMMARY', 'EXPERIENCE', 'PROJECTS', 'SKILLS', 'CERTIFICATIONS', 'EDUCATION', 'LANGUAGES']);
  assert.match(t, /^- Resolve 40 tickets a week/m);
  assert.doesNotMatch(t, /[•·–—→★✓]/);
  assert.doesNotMatch(t, /^#|\*\*|\|\s*---|<\w+>/m);
  assert.match(t, /Mar 2023 - Present/);
});

test('output is stable: same input, same string, no dates added', () => {
  const p = sample();
  assert.equal(toMarkdown(p), toMarkdown(p));
  assert.equal(toPlainText(p), toPlainText(p));
  assert.doesNotMatch(toMarkdown(p), /20(2[6-9]|3\d)-\d\d-\d\d/);
});

test('does not mutate the profile', () => {
  const p = sample();
  const before = JSON.stringify(p);
  toMarkdown(p); toPlainText(p);
  assert.equal(JSON.stringify(p), before);
});

test('section order and hidden are respected', () => {
  const opts = { sections: { order: ['skills', 'education'], hidden: ['summary', 'languages'] } };
  assert.deepEqual(heads(toMarkdown(sample(), opts)), ['Skills', 'Education', 'Experience', 'Projects', 'Certifications']);
  const t = toPlainText(sample(), opts);
  assert.deepEqual(capsHeads(t).filter((h) => h !== 'ALEX RIVERA'), ['SKILLS', 'EDUCATION', 'EXPERIENCE', 'PROJECTS', 'CERTIFICATIONS']);
  assert.doesNotMatch(t, /IT support analyst with 5 years/);
});

test('invalid options fall back to defaults', () => {
  assert.deepEqual(heads(toMarkdown(sample(), { sections: { order: 'x', hidden: 7 } })), MD_HEADS);
  assert.deepEqual(heads(toMarkdown(sample(), null)), MD_HEADS);
});

test('empty sections are skipped', () => {
  const p = sample();
  p.certificates = [];
  delete p.languages;
  p.projects = undefined;
  p.basics.summary = '';
  assert.deepEqual(heads(toMarkdown(p)), ['Experience', 'Skills', 'Education']);
  const t = toPlainText(p);
  assert.doesNotMatch(t, /CERTIFICATIONS|LANGUAGES|PROJECTS|SUMMARY/);
  assert.equal(toMarkdown({}), '');
  assert.equal(toPlainText({}), '');
});

test('markdown escapes special characters', () => {
  const p = {
    basics: { name: 'A*B_C', label: '# Lead [dev]', summary: '1. first <b>bold</b> | pipe `tick` ~x~' },
    work: [{ name: 'Foo & Co_ *', position: 'Dev', highlights: ['- not a nested list', '+ plus', '[link](http://evil.example)', 'a\\b'] }],
    skills: [{ name: 'C#', keywords: ['*nix', 'snake_case'] }],
  };
  const md = toMarkdown(p);
  assert.match(md, /^# A\\\*B\\_C$/m);
  assert.match(md, /\\# Lead \\\[dev\\\]/);
  assert.match(md, /1\\\. first \\<b\\>bold\\<\/b\\> \\\| pipe \\`tick\\` \\~x\\~/);
  assert.match(md, /### Dev, Foo & Co\\_ \\\*/);
  assert.match(md, /^- \\- not a nested list$/m);
  assert.match(md, /^- \\\+ plus$/m);
  assert.match(md, /^- \\\[link\\\]\(http:\/\/evil\.example\)$/m);
  assert.match(md, /a\\\\b/);
  assert.match(md, /C\\#: \\\*nix, snake\\_case/);
  assert.doesNotMatch(md, /(?<!\\)<b>/);
});

test('multi-line field text collapses to one line (no injected block syntax)', () => {
  const md = toMarkdown({ basics: { name: 'X', summary: 'line one\n\n## Fake heading' } });
  assert.deepEqual(heads(md), ['Summary']);
});

test('plain text keeps special characters as they are', () => {
  const t = toPlainText({ basics: { name: 'A*B_C', label: 'x · y' }, skills: [{ name: 'C#', keywords: ['*nix'] }] });
  assert.match(t, /^A\*B_C$/m);
  assert.match(t, /x \| y/);
  assert.match(t, /C#: \*nix/);
});

test('only the profile\'s own links appear', () => {
  const md = toMarkdown(sample());
  const urls = md.match(/https?:\/\/[^\s>)]+/g) || [];
  const allowed = JSON.stringify(sample());
  for (const u of urls) assert.ok(allowed.includes(u.replace(/\\/g, '')), u);
});

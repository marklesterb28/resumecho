// Copy prompt: contact placeholders, budgets, answer parsing and the "possibly made up" check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPrompt, parseAnswer, checkAnswer, redact, restore, contactValues, trimAd, TEMPLATES } from '../extension/lib/prompt.js';
import { matchAd } from '../extension/lib/match.js';

const sample = JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const ad = readFileSync(new URL('../extension/data/sample-job-ad.txt', import.meta.url), 'utf8');

const person = {
  basics: { name: 'Alex Rivera', email: 'alex@example.com', phone: '+64 21 555 0100', url: 'https://alexrivera.dev',
    summary: 'Support analyst. Portfolio: alexrivera.dev.', profiles: [{ network: 'LinkedIn', url: 'https://www.linkedin.com/in/alexrivera' }] },
  work: [{ name: 'Acme', position: 'Analyst', startDate: '2020-01', endDate: '2023-01',
    highlights: ['Responsible for 40 tickets a week in ServiceNow.', 'Alex Rivera wrote the KB; mark each article reviewed.'] }],
};

test('contact info is left out by default and the exact value comes back', () => {
  const p = buildPrompt('rewrite-role', { profile: person, workIndex: 0 });
  assert.ok(!p.text.includes('Alex Rivera'));
  assert.ok(p.text.includes('[NAME] wrote the KB'));
  assert.deepEqual(p.placeholders.sort(), ['NAME']);
  // "mark" the verb is not the name; only whole, same-case words are swapped
  assert.ok(p.text.includes('mark each article'));
  assert.equal(restore('Built [WEBSITE] with [NAME].', [['WEBSITE', 'alexrivera.dev'], ['NAME', 'Alex Rivera']]), 'Built alexrivera.dev with Alex Rivera.');
});

test('the short URL that was swapped out is the one put back', () => {
  const p = buildPrompt('tailor', { profile: person, adText: 'Analyst\nRequirements:\n- ServiceNow', match: matchAd(person, 'ServiceNow') });
  assert.ok(p.text.includes('Portfolio: [WEBSITE].'));
  const out = checkAnswer(p, 'SUMMARY: Support analyst. Portfolio: [WEBSITE].', person);
  assert.equal(out.lines[0].text, 'Support analyst. Portfolio: alexrivera.dev.');
});

test('contact info included: the text is sent as is', () => {
  const p = buildPrompt('rewrite-role', { profile: person, workIndex: 0 }, { includeContact: true });
  assert.ok(p.text.includes('Alex Rivera wrote the KB'));
  assert.deepEqual(p.placeholders, []);
});

test('redact handles email, phone and profile URLs', () => {
  const t = redact('Mail alex@example.com or +64 21 555 0100, linkedin.com/in/alexrivera', contactValues(person));
  assert.equal(t, 'Mail [EMAIL] or [PHONE], [LINKEDIN]');
});

test('every template fits its budget on the sample profile', () => {
  const m = matchAd(sample, ad);
  for (const id of Object.keys(TEMPLATES)) {
    const p = buildPrompt(id, { profile: sample, workIndex: 0, adText: ad, match: m });
    assert.ok(p.chars <= p.budget, `${id}: ${p.chars} > ${p.budget}`);
    assert.ok(Object.keys(p.slots).length > 0);
  }
});

test('a long job ad is cut, title and requirements kept', () => {
  const long = ['IT Support Engineer', 'About us', 'x'.repeat(3000), 'Requirements:', '- Intune', 'Benefits', 'y'.repeat(3000)].join('\n');
  const t = trimAd(long, 1000);
  assert.ok(t.cut);
  assert.ok(t.text.includes('IT Support Engineer') && t.text.includes('Intune'));
  assert.ok(t.text.length <= 1000);
});

test('answers parse with markdown, numbering quirks and wrapped lines', () => {
  const got = parseAnswer('Sure! Here are the bullets:\n**BULLET 1:** Cleared 40 tickets a week\nin ServiceNow.\n- Bullet 2 - Wrote the KB.\nR1-B3: Third.\nr2 - b1. Fourth\n```');
  assert.deepEqual(got, [
    { tag: 'BULLET 1', text: 'Cleared 40 tickets a week in ServiceNow.' },
    { tag: 'BULLET 2', text: 'Wrote the KB.' },
    { tag: 'R1-B3', text: 'Third.' },
    { tag: 'R2-B1', text: 'Fourth' },
  ]);
});

test('check flags made-up numbers and tools, weak openings and leftover placeholders', () => {
  const p = buildPrompt('rewrite-role', { profile: person, workIndex: 0 });
  const { lines, missingTags } = checkAnswer(p, [
    'BULLET 1: Cleared 40 tickets a week in ServiceNow, cutting backlog 35%.',
    'BULLET 2: Responsible for Kubernetes clusters and [NUMBER] KB articles.',
  ].join('\n'), person);
  const flags = (i) => lines[i].flags.map((f) => f.text).join(' | ');
  assert.match(flags(0), /Possibly made up: 35/);
  assert.doesNotMatch(flags(0), /40/);
  assert.match(flags(1), /Kubernetes/);
  assert.match(flags(1), /Weak opening/);
  assert.match(flags(1), /Fill in \[NUMBER\]/);
  assert.deepEqual(missingTags, []);
});

test('a capital at the start of a sentence is not a made-up name', () => {
  const p = buildPrompt('rewrite-role', { profile: person, workIndex: 0 });
  const { lines } = checkAnswer(p, 'BULLET 1: Cleared 40 tickets a week in ServiceNow. Wrote fixes.', person);
  assert.ok(!lines[0].flags.some((f) => f.kind === 'bad'), JSON.stringify(lines[0].flags));
});

test('unknown tags and missing answers are reported', () => {
  const p = buildPrompt('rewrite-role', { profile: person, workIndex: 0 });
  const out = checkAnswer(p, 'BULLET 1: Cleared 40 tickets a week in ServiceNow.\nBULLET 7: Extra.', person);
  assert.match(out.lines[1].flags[0].text, /Unknown tag/);
  assert.deepEqual(out.missingTags, ['BULLET 2']);
});

test('ad keywords that now show up are reported', () => {
  const m = matchAd(person, 'Help desk analyst\nRequirements:\n- ServiceNow\n- Knowledge base');
  const p = buildPrompt('tailor', { profile: person, adText: 'x', match: m });
  const out = checkAnswer(p, 'R1-B2: Wrote 40 knowledge base articles in ServiceNow.', person, { targets: m.terms });
  assert.ok(out.lines[0].flags.some((f) => f.kind === 'ok'), JSON.stringify(out.lines[0].flags));
});

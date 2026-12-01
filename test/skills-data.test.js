import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSkills } from '../extension/lib/match.js';
import { SKILLS, SKILLS_CREDITS } from '../extension/data/skills.js';

const byId = new Map(SKILLS.map((s) => [s.id, s]));
const labels = (text) => findSkills(text).map((id) => byId.get(id).label);
const sources = (text) => findSkills(text).map((id) => byId.get(id).source);

test('skill ids are unique across the hand-written, O*NET and ESCO lists', () => {
  assert.equal(byId.size, SKILLS.length);
  assert.ok(SKILLS.some((s) => s.source === 'onet'));
  assert.ok(SKILLS.some((s) => s.source === 'esco'));
});

test('both generated lists carry their credit', () => {
  assert.ok(SKILLS_CREDITS.some((c) => c.includes('O*NET 31.0 Database')));
  assert.ok(SKILLS_CREDITS.some((c) => c.includes('This service uses the ESCO classification of the European Commission.')));
});

test('ESCO knowledge skills match by name and short name', () => {
  assert.deepEqual(sources('Experience with ABAP and COBOL'), ['esco', 'esco']);
  assert.ok(labels('Knowledge of cardiology').includes('cardiology'));
  assert.ok(labels('Install LEDs and solar cells').includes('optoelectronic devices'));
});

test('everyday words do not match ESCO acronyms or names', () => {
  // "Led", "did", "less", "wild", "salt" and "unity" are ESCO short names only with capitals.
  const found = findSkills('Led a team that did less with wild rage and salt, in unity.');
  assert.ok(found.every((id) => byId.get(id).source !== 'esco'), JSON.stringify(found));
  // Vague one-word neighbours were dropped: none of these words is a skill on its own.
  assert.deepEqual(findSkills('handle billing, collections and audit tasks; alarms, sounds and confidence'), []);
});

test('the hand-written list wins over generated entries', () => {
  assert.deepEqual(sources('Active Directory and PowerShell'), ['project', 'project']);
});

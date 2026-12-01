// Checks that the onboarding pieces are connected the way the spec says. The app pages need a
// browser, so these read the source and look for the connections that matter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL(`../extension/${f}`, import.meta.url), 'utf8');

test('first install opens the app once, only on install', () => {
  const bg = src('background.js');
  assert.match(bg, /onInstalled\.addListener\(\(details\) =>[\s\S]*shouldOpenOnInstall\(details\)[\s\S]*openOptionsPage/);
});

test('the reviewed flag is only set by markReviewed, never by just visiting a tab', () => {
  const app = src('app.js');
  const writes = app.match(/profileReviewed\s*=\s*true/g) || [];
  assert.equal(writes.length, 1);
  assert.match(app, /async function markReviewed\(\)[\s\S]{0,120}profileReviewed = true/);
  const showTab = app.slice(app.indexOf('function showTab'), app.indexOf('// ---- guided tour'));
  assert.doesNotMatch(showTab, /profileReviewed|save\(/);
});

test('every tab with an empty state uses the shared emptyState helper', () => {
  for (const f of ['app.js', 'applications-tab.js']) assert.match(src(f), /emptyState\(/);
  assert.doesNotMatch(src('applications-tab.js'), /class: 'panel empty'/);
});

test('the Sync and Tailor empty states offer a button', () => {
  const app = src('app.js');
  assert.match(app, /emptyState\('Nothing synced yet'[\s\S]*?\[\[`Show fields for/);
  assert.match(app, /emptyState\('No job ad yet'[\s\S]*?\[\['Try a sample ad'/);
});

test('About can bring the setup checklist back', () => {
  assert.match(src('app.js'), /checklistDismissed = false/);
});

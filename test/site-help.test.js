import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteHelp } from '../extension/lib/site-help.js';

test('hidden when the browser cannot ask for access', () => {
  assert.equal(siteHelp('Indeed', { available: false }), null);
});
test('names the site and explains asking and removing', () => {
  const t = siteHelp('Indeed');
  assert.match(t.title, /Indeed/);
  const all = t.lines.join(' ');
  assert.match(all, /asks you to allow/);
  assert.match(all, /remove/);
});
test('says the user can decline', () => {
  assert.match(siteHelp('Indeed').lines.join(' '), /say no/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowWelcome } from '../extension/lib/welcome.js';

test('shows on first open: no profile, not dismissed', () => {
  assert.equal(shouldShowWelcome({ profile: null, settings: {} }), true);
});
test('hidden once dismissed', () => {
  assert.equal(shouldShowWelcome({ profile: null, settings: { welcomeSeen: true } }), false);
});
test('hidden when a profile exists', () => {
  assert.equal(shouldShowWelcome({ profile: { basics: {} }, settings: {} }), false);
});
test('reopening from About always shows it', () => {
  assert.equal(shouldShowWelcome({ profile: { basics: {} }, settings: { welcomeSeen: true }, reopened: true }), true);
});
test('copes with missing settings', () => {
  assert.equal(shouldShowWelcome({ profile: null }), true);
  assert.equal(shouldShowWelcome(), true);
});

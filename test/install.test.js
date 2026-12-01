import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldOpenOnInstall } from '../extension/lib/install.js';

test('opens on a fresh install', () => assert.equal(shouldOpenOnInstall({ reason: 'install' }), true));
test('not on update or browser update', () => {
  assert.equal(shouldOpenOnInstall({ reason: 'update' }), false);
  assert.equal(shouldOpenOnInstall({ reason: 'chrome_update' }), false);
});
test('copes with nothing', () => assert.equal(shouldOpenOnInstall(), false));

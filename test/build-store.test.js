import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkManifest, storeManifest } from '../tools/build-store.mjs';

const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));

test('the shipped manifest passes the store check', () => {
  assert.deepEqual(checkManifest(manifest), []);
});

test('the check rejects a prototype name and broad host access', () => {
  const bad = { ...manifest, name: 'Resumecho (prototype)', host_permissions: ['<all_urls>'] };
  assert.ok(checkManifest(bad).length >= 2);
});

test('the store manifest drops the Firefox-only keys and keeps the rest', () => {
  const m = storeManifest(manifest);
  assert.equal(m.browser_specific_settings, undefined);
  assert.equal(m.background.scripts, undefined);
  assert.equal(m.background.service_worker, manifest.background.service_worker);
  assert.ok(manifest.browser_specific_settings, 'the source manifest is untouched');
});

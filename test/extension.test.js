import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE_IDS } from '../extension/lib/sites.js';
import { originsFor } from '../extension/lib/site-access.js';

const read = (p) => readFileSync(new URL(`../extension/${p}`, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

test('the extension asks for no site at install; each job site is optional', () => {
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting', 'storage']);
  // Plus one optional pattern for "fetch the ad from a link" on the Tailor tab: asked per site, only on a button press.
  assert.deepEqual(manifest.optional_host_permissions, [...SITE_IDS.flatMap(originsFor), 'https://*/*']);
});

test('site patterns cover the domain and its subdomains only', () => {
  assert.deepEqual(originsFor('linkedin'), ['*://*.linkedin.com/*']);
  assert.ok(originsFor('seek').includes('*://*.jobstreet.com/*'));
});

test('the background worker is a module, for Chrome and Firefox', () => {
  assert.equal(manifest.background.type, 'module');
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.deepEqual(manifest.background.scripts, ['background.js']);
});

test('content scripts are plain scripts: no import or export statements', () => {
  // They are injected with executeScript({ files }) and registered as content scripts,
  // where module syntax is a syntax error.
  for (const f of ['lib/fill-core.js', 'lib/job-read.js', 'lib/interrupts.js', 'lib/auto-page.js', 'inline.js', 'lib/guidance.js', 'guide.js']) {
    const code = read(f).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /^\s*(import|export)\s/m, f);
  }
});

test('the inline button never presses Save and keeps its UI closed to the page', () => {
  const code = read('inline.js');
  assert.match(code, /attachShadow\(\{ mode: 'closed' \}\)/);
  assert.doesNotMatch(code, /\.submit\(|requestSubmit/);
  // fill-core may click only form controls (checkbox, switch, radio: `c.el`, `c.radios[..]`, `r`),
  // and only when the state differs; plus the suggestion (`hit`) of a typeahead listbox, chosen from
  // [role=listbox] [role=option] only and never a create-new one. Any other click, and any submit, fails here.
  const core = read('lib/fill-core.js');
  assert.doesNotMatch(core, /\.submit\(|requestSubmit/);
  assert.doesNotMatch(core.replace(/\b(c\.el|c\.radios\[s\]|r|hit)\.click\(\)/g, ''), /\.click\(\)/);
});

test('the inline button container takes no clicks, so it cannot block other extensions', () => {
  const code = read('inline.js');
  assert.match(code, /width:0;height:0;z-index:2147483647;pointer-events:none;/);
  assert.match(code, /\.btn, \.menu \{ pointer-events: auto; \}/);
  // Hidden parts are display:none, not just transparent.
  assert.match(code, /btn\.style\.display = 'none'/);
  assert.match(code, /menu\.style\.display = 'none'/);
});

test('after a fill, the field offers Undo that puts back the earlier text', () => {
  const code = read('inline.js');
  assert.match(code, /const before = textOf\(root\)/);
  assert.match(code, /undo\?\.key === f\.key/);
  assert.match(code, /function doUndo\(\)/);
  // The undo is dropped when the button moves to another field or hides.
  assert.ok((code.match(/undo = null;/g) || []).length >= 3);
});

test('fill whole form: one entry at a time, asks when two fit, never presses Save, can be undone', () => {
  const core = read('lib/fill-core.js');
  assert.match(core, /function fillForm\(/);
  assert.match(core, /ambiguous: cands\.length > 1 && cands\[0\]\.score === cands\[1\]\.score/);
  assert.match(core, /else if \(!ambiguous\) c = cands\[0\]/);
  assert.match(core, /function undoForm\(\)/);
  // The undo list survives the popup injecting the engine again before Undo.
  assert.match(core, /globalThis\.__resumechoLastForm = undo/);
  const inline = read('inline.js');
  // While the form is being filled, focus moving through the fields must not move the menu.
  assert.match(inline, /if \(F\.isBusy\(\)\) return;/);
  assert.match(read('popup.js'), /ResumechoFill\.fillForm\(/);
});

test('live LinkedIn fixes: one paragraph per line in ProseMirror, late refocus ignored, Escape stays ours', () => {
  const core = read('lib/fill-core.js');
  assert.match(core, /closest\('\.ProseMirror'\) \? 'insertParagraph' : 'insertLineBreak'/);
  assert.match(core, /quietUntil = Date\.now\(\) \+ 600/);
  assert.match(read('inline.js'), /e\.key === 'Escape' && menuOpen\) \{ e\.preventDefault\(\); e\.stopPropagation\(\);/);
});

test('live Indeed fix: in a list editor each line becomes its own bullet, and bullet marks do not count as a mismatch', () => {
  const core = read('lib/fill-core.js');
  assert.match(core, /closest\('li'\)/);
  const squash = new Function(`return ${core.match(/const squash = (\(s\) => [^;]+);/)[1]}`)();
  assert.equal(squash('Intro.\n• One.\n• Two.'), squash('Intro.\nOne.\nTwo.'));
});

test('menu: a Summary box outside a role form offers page-wide fields only, not every role description', () => {
  assert.match(read('inline.js'), /if \(!roleForm && pageWide\.length\) return pageWide;/);
});

test('guided run: the background answers the app, popup and page bar, and never navigates the app tab', () => {
  const bg = read('background.js');
  assert.match(bg, /msg\?\.type === 'resumecho:run'/);
  assert.match(bg, /startsWith\(chrome\.runtime\.getURL\(''\)\)/);
  // The bar on the page offers the next site; it never goes there by itself.
  assert.match(read('inline.js'), /never navigates by itself/);
});

test('guided run spotlight: points at the site button, dims the page, never takes the click', () => {
  const code = read('inline.js');
  assert.match(code, /function findOpener\(st\)/);
  assert.match(code, /\.ring \{ position: fixed; display: none; pointer-events: none;/);
  assert.match(code, /0 0 0 100vmax rgba/); // the dimming around the spotlight
  assert.match(code, /NOT_A_FORM = \/profile language/); // LinkedIn's interface-language setting is not the Languages section
  assert.doesNotMatch(code, /target\.click\(|opener\.el\.click\(/); // it points; the user clicks
});

test('Undo in a rich-text field puts back its old markup, so blank lines between paragraphs survive', () => {
  const code = read('inline.js');
  assert.match(code, /beforeHtml = root\.isContentEditable \? root\.innerHTML : null/);
  assert.match(code, /execCommand\('insertHTML', false, beforeHtml\)/);
});

test('Fill this form refuses a role form while the guide is on a page-wide step', () => {
  const core = read('lib/fill-core.js');
  assert.match(core, /c\.id === '' && 'id' in opts && cands\.some\(\(x\) => x\.id && x\.score > c\.score\)/);
});

test('Applications tab: built with textContent only, wired into the app, never touches a job site', () => {
  const tab = read('applications-tab.js');
  assert.doesNotMatch(tab, /innerHTML|insertAdjacentHTML|chrome\.tabs|executeScript/);
  assert.match(read('app.html'), /data-tab="applications"/);
  assert.match(read('app.html'), /id="tab-applications"/);
  assert.match(read('app.js'), /applications: drawApps/);
});

test('reminders: alarms and notifications are optional, never asked at install', () => {
  assert.deepEqual(manifest.optional_permissions.sort(), ['alarms', 'notifications']);
  assert.ok(!manifest.permissions.includes('alarms') && !manifest.permissions.includes('notifications'));
});

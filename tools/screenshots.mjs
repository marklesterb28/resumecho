// Screenshots for the README, taken in headless Edge or Chrome with the fictional sample profile.
// Default look: the Terminal theme in dark mode. Pass --theme=plain --mode=light --suffix=-light for a light set
// (files get the suffix, e.g. 1-sync-light.png; the tiles and the inline-page shots are skipped for a suffixed run).
// No real profile is ever shown. Needs the dev server: node tools/serve.mjs
//   node tools/screenshots.mjs [http://localhost:8792]
// Writes docs/shots/*.png at 2x. Uses only Node's built-ins (fetch, WebSocket).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// --store: the Chrome/Edge store set instead (1280x800 at 1x, plus the 440x280 promo tile) in docs/store/screenshots.
const store = process.argv.includes('--store');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).split('=')[1];
const theme = opt('theme', 'terminal'), mode = opt('mode', 'dark'), suffix = opt('suffix', '');
const base = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'http://localhost:8792';
const out = resolve(new URL(store ? '../docs/store/screenshots' : '../docs/shots', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const exe = browsers.find(existsSync);
if (!exe) throw new Error('No Edge or Chrome found.');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const port = 9300 + Math.floor(Math.random() * 500);
const profileDir = mkdtempSync(join(tmpdir(), 'resumecho-shots-'));
const browser = spawn(exe, [`--headless=new`, `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`,
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });

let page;
for (let i = 0; i < 50 && !page; i++) {
  await sleep(200);
  try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
}
if (!page) throw new Error('The browser did not start.');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
let id = 0;
const waiting = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
});
const send = (method, params = {}) => new Promise((ok, bad) => {
  const n = ++id;
  waiting.set(n, (m) => (m.error ? bad(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
const run = async (js) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const go = async (path, wait = 1500) => { await send('Page.navigate', { url: base + path }); await sleep(wait); };
const shot = async (name, clip) => {
  const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(join(out, `${name}${suffix}.png`), Buffer.from(r.data, 'base64'));
  console.log(`${store ? 'docs/store/screenshots' : 'docs/shots'}/${name}${suffix}.png`);
};

mkdirSync(out, { recursive: true });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: store ? 1 : 2, mobile: false });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });

try {
  if (store) {
    await go('/extension/app.html#profile');
    await run(`localStorage.clear(); localStorage.setItem('resumecho:theme', JSON.stringify({ theme: '${theme}', mode: '${mode}' })); [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use the sample profile').click();
      await new Promise((r) => setTimeout(r, 800));
      const s = JSON.parse(localStorage.getItem('resumecho:settings') || '{}');
      localStorage.setItem('resumecho:settings', JSON.stringify({ ...s, checklistDismissed: true, signedIn: { linkedin: true, indeed: true } }));`);
    await send('Page.reload'); await sleep(1500); // a reload, so the saved theme is read
    await go('/extension/app.html#sync');
    await run(`document.querySelector('.toast, [role="status"]')?.remove(); scrollTo(0, 0);`);
    await shot('1-sync');
    await go('/extension/app.html#tailor');
    await run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Try a sample ad')?.click(); await new Promise((r) => setTimeout(r, 1200));`);
    await shot('2-tailor');
    await go('/extension/app.html#profile');
    await shot('3-advice');
    await go('/extension/app.html#profile');
    await shot('4-profile');
    if (!suffix) {
    await send('Emulation.setDeviceMetricsOverride', { width: 440, height: 280, deviceScaleFactor: 1, mobile: false });
    await go('/docs/store/promo-tile.html');
    await shot('promo-tile-440x280');
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 560, deviceScaleFactor: 1, mobile: false });
    await go('/docs/store/marquee-tile.html');
    await shot('marquee-tile-1400x560');
    }
    process.exitCode = 0;
  } else {
  // The app with the sample profile, signed in to LinkedIn and Indeed so the guided run has steps.
  await go('/extension/app.html#profile');
  await run(`localStorage.clear(); localStorage.setItem('resumecho:theme', JSON.stringify({ theme: '${theme}', mode: '${mode}' })); [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use the sample profile').click();
    await new Promise((r) => setTimeout(r, 800));
    const s = JSON.parse(localStorage.getItem('resumecho:settings') || '{}');
    localStorage.setItem('resumecho:settings', JSON.stringify({ ...s, checklistDismissed: true, signedIn: { linkedin: true, indeed: true } }));`);
    await send('Page.reload'); await sleep(1500); // a reload, so the saved theme is read
  await go('/extension/app.html#sync');
  await run(`document.querySelector('.toast, [role="status"]')?.remove(); scrollTo(0, 0);`);
  await shot('app-sync');
  await go('/extension/app.html#profile');
  await shot('app-advice');

  // The ⇄ menu in a role form, with the Whole form row.
  await go('/test/inline-fixture.html');
  await run(`while (!window.ready) await new Promise((r) => setTimeout(r, 100));
    document.getElementById('jt').focus(); await new Promise((r) => setTimeout(r, 600));
    document.querySelector('resumecho-fill').shadowRoot.querySelector('.btn').click();
    await new Promise((r) => setTimeout(r, 400));`);
  await shot('inline-menu', { x: 0, y: 0, width: 800, height: 620 });

  // The guided run: the page dims and the role's own Edit button is lit.
  await go('/test/inline-fixture.html?run=1', 2500);
  await shot('guided-run');
  }
} finally {
  ws.close();
  browser.kill();
  await sleep(500);
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* the browser may still hold it */ }
}

// Real-DOM test helper: runs a fixture page in headless Edge or Chrome, driven over the DevTools
// protocol with Node's own fetch and WebSocket (no dependencies). For tests of in-page code
// (extension/lib/fill-core.js) that needs a real DOM, real events and real layout.
//
//   const browser = await launchBrowser();           // null when no Edge or Chrome is installed
//   const page = await browser.open(html);           // page.run('js body that may await and return') -> value
//   await browser.close();
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EXES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchBrowser() {
  const exe = EXES.find(existsSync);
  if (!exe) return null;
  const port = 9800 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(join(tmpdir(), 'resumecho-test-'));
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  const api = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(`${api}/json/version`)).ok; } catch { /* not up yet */ }
  }
  if (!up) { proc.kill(); return null; }

  const pages = [];
  async function open(html) {
    const tab = await (await fetch(`${api}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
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
    const page = {
      async run(js) {
        const r = await send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      close: async () => { ws.close(); await fetch(`${api}/json/close/${tab.id}`).catch(() => {}); },
    };
    await send('Page.enable');
    await send('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
    for (let i = 0; i < 50; i++) { // wait for the document to be ready
      await sleep(100);
      try { if (await page.run('return document.readyState === "complete" && location.protocol === "data:"')) break; } catch { /* navigating */ }
    }
    pages.push(page);
    return page;
  }
  return {
    open,
    async close() {
      for (const p of pages) await p.close().catch(() => {});
      proc.kill();
      await sleep(300);
      try { rmSync(profile, { recursive: true, force: true }); } catch { /* browser still releasing files */ }
    },
  };
}

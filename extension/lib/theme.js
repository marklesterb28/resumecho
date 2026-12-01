// Theme choice: which look ("terminal" or "plain") and which brightness ("auto", "light", "dark").
// Saved on this computer only. Pure helpers first so they can be tested without a browser.
import * as store from './store.js';

export const THEMES = ['terminal', 'plain'];
export const MODES = ['auto', 'light', 'dark'];
export const DEFAULT_PREFS = { theme: 'terminal', mode: 'auto' };

export function normalizePrefs(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    theme: THEMES.includes(r.theme) ? r.theme : DEFAULT_PREFS.theme,
    mode: MODES.includes(r.mode) ? r.mode : DEFAULT_PREFS.mode,
  };
}

export function nextTheme(t) { return t === 'plain' ? 'terminal' : 'plain'; }
export function nextMode(m) { return MODES[(MODES.indexOf(m) + 1) % MODES.length]; }

// Sets data attributes on <html>; the CSS does the rest. "auto" leaves data-mode off (follows the system).
export function applyPrefs(root, prefs) {
  const p = normalizePrefs(prefs);
  root.setAttribute('data-theme', p.theme);
  if (p.mode === 'auto') root.removeAttribute('data-mode'); else root.setAttribute('data-mode', p.mode);
  return p;
}

export async function loadPrefs() { return normalizePrefs(await store.get('theme')); }

export async function savePrefs(prefs) {
  const p = normalizePrefs(prefs);
  await store.set('theme', p);
  // Mirror to page storage so theme-init.js can read it before first paint (extension storage is async).
  try { localStorage.setItem('resumecho:theme', JSON.stringify(p)); } catch { /* ignore */ }
  return p;
}

// Adds the two header buttons and wires them. Call once per page.
export async function mountToggles(host, root = document.documentElement) {
  let prefs = applyPrefs(root, await loadPrefs());
  try { localStorage.setItem('resumecho:theme', JSON.stringify(prefs)); } catch { /* ignore */ }
  const mk = (id) => { const b = document.createElement('button'); b.id = id; b.type = 'button'; b.className = 'theme-btn'; return b; };
  const themeBtn = mk('theme-toggle'), modeBtn = mk('mode-toggle');
  const label = () => {
    themeBtn.textContent = prefs.theme === 'plain' ? 'Theme: Plain' : 'Theme: Terminal';
    themeBtn.title = 'Switch between the Terminal theme and the Plain theme';
    modeBtn.textContent = { auto: 'Auto', light: 'Light', dark: 'Dark' }[prefs.mode];
    modeBtn.title = 'Brightness: Auto follows your computer, or force Light or Dark';
  };
  const change = async (patch) => { prefs = applyPrefs(root, { ...prefs, ...patch }); label(); await savePrefs(prefs); };
  themeBtn.addEventListener('click', () => change({ theme: nextTheme(prefs.theme) }));
  modeBtn.addEventListener('click', () => change({ mode: nextMode(prefs.mode) }));
  label();
  host.append(themeBtn, modeBtn);
}

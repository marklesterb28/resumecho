// Local storage: chrome.storage.local inside the extension, localStorage when the
// app page is opened from a dev server. Nothing is ever sent anywhere.
const ext = typeof chrome !== 'undefined' && chrome.storage?.local;
const PREFIX = 'resumecho:';

export async function get(key, fallback = null) {
  if (ext) {
    const r = await chrome.storage.local.get(key);
    return r[key] ?? fallback;
  }
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

export async function set(key, value) {
  if (ext) return chrome.storage.local.set({ [key]: value });
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* private mode: keep in memory only */ }
}

export const inExtension = Boolean(ext);

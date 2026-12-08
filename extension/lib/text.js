// Small text helpers shared by renderers, matcher and linter. No DOM, no browser APIs.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2021-10" -> "Oct 2021"; "2021" -> "2021"; "" -> "" */
export function fmtMonth(date) {
  if (!date) return '';
  const [y, m] = String(date).split('-');
  return m ? `${MONTHS[Number(m) - 1]} ${y}` : y;
}

/** Date range as job sites show it: "Oct 2021 – Jul 2023", "Oct 2025 – Present". */
export function fmtRange(start, end) {
  return `${fmtMonth(start)} – ${end ? fmtMonth(end) : 'Present'}`;
}

/** The entry a rendered field belongs to: "work:acme:2021-01" for a role's fields, '' for page-wide ones. */
export const entryOf = (key) => (key.includes(':') ? key.slice(0, key.lastIndexOf(':')) : '');

/** Bullet list with a site's bullet mark. */
export function bullets(lines, mark = '• ') {
  return (lines || []).map((l) => mark + l).join('\n');
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s)]+/gi;

export function findUrls(text) {
  return String(text || '').match(URL_RE) || [];
}

/** Remove URLs (for sites that reject links). Tidies the space left behind. */
export function stripUrls(text) {
  return String(text || '')
    .replace(URL_RE, '')
    .replace(/[ \t]+([.,;:)])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+$/gm, '');
}

/** Lower-case, unify dashes and quotes, collapse spaces. Used for matching only. */
export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
}

/**
 * Tokens for phrase matching. Keeps characters that matter in tech names
 * (c#, c++, .net, sc-300, node.js) and drops other punctuation.
 */
export function tokens(text) {
  return normalize(text)
    .replace(/[^a-z0-9#+.\-/ ]+/g, ' ')
    .split(/[\s/]+/)
    .map((t) => t.replace(/^[.\-]+|[.\-]+$/g, ''))
    .filter(Boolean);
}

/** Very small singular form for matching ("tickets" ~ "ticket", "policies" ~ "policy"). */
export function stem(token) {
  if (token.length > 4 && token.endsWith('ies')) return token.slice(0, -3) + 'y';
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss') && !/\d/.test(token)) return token.slice(0, -1);
  return token;
}

export function slug(text) {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function sentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+(?=[A-Z0-9])/).filter((s) => s.trim());
}

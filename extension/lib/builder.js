// Resume builder options: layout choices only (theme, accent, font, page size, section order and
// visibility). They live under the storage key `builder`, never in the master profile or the
// x-resumecho block. A tailored version may carry `version.builder` to override the global default.
// Pure except load/save, which take the store (get/set, see lib/store.js) as an argument.
import * as defaultStore from './store.js';

export const STORAGE_KEY = 'builder';
export const MIN_CONTRAST = 4.5; // WCAG AA for body-size text on white

// JSON Resume sections the builder can place, in default order.
export const SECTION_IDS = ['summary', 'work', 'projects', 'skills', 'certificates', 'education', 'languages'];

// System stacks only, plus the bundled Departure Mono. No remote fonts.
export const FONTS = {
  sans: { label: 'Sans', stack: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
  serif: { label: 'Serif', stack: 'Georgia, "Times New Roman", Times, serif' },
  mono: { label: 'Mono', stack: 'ui-monospace, Menlo, Consolas, "Courier New", monospace' },
  terminal: { label: 'Terminal', stack: '"Departure Mono", ui-monospace, Menlo, Consolas, monospace' },
};

export const PAGE_SIZES = ['letter', 'a4'];

// Short safe palette: every entry passes MIN_CONTRAST on white.
export const ACCENTS = ['#1f4e79', '#7a1f1f', '#1f6b3a', '#4a2c7a', '#333333'];

export const DEFAULT_OPTIONS = Object.freeze({
  theme: 'plain',
  accent: ACCENTS[0],
  font: 'sans',
  pageSize: 'letter',
  sections: Object.freeze({ order: Object.freeze([...SECTION_IDS]), hidden: Object.freeze([]) }),
});

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const THEME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

function canonHex(v) {
  if (typeof v !== 'string' || !HEX.test(v.trim())) return null;
  let h = v.trim().slice(1).toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return '#' + h;
}

function cleanIds(list) {
  const out = [];
  for (const id of Array.isArray(list) ? list : []) if (SECTION_IDS.includes(id) && !out.includes(id)) out.push(id);
  return out;
}

/** Fill defaults, drop unknown or invalid values. Always returns a fresh plain object. */
export function normalizeOptions(input) {
  const i = input && typeof input === 'object' ? input : {};
  const order = cleanIds(i.sections?.order);
  for (const id of SECTION_IDS) if (!order.includes(id)) order.push(id);
  return {
    theme: typeof i.theme === 'string' && THEME_ID.test(i.theme) ? i.theme : DEFAULT_OPTIONS.theme,
    accent: canonHex(i.accent) ?? DEFAULT_OPTIONS.accent,
    font: Object.hasOwn(FONTS, i.font) ? i.font : DEFAULT_OPTIONS.font,
    pageSize: PAGE_SIZES.includes(i.pageSize) ? i.pageSize : DEFAULT_OPTIONS.pageSize,
    sections: { order, hidden: cleanIds(i.sections?.hidden) },
  };
}

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(canonHex(a)), luminance(canonHex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Is this accent readable on white? { pass, ratio, min, fallback }.
 * fallback is the colour itself when it passes, else the same hue darkened until it does.
 */
export function checkAccent(accent) {
  const hex = canonHex(accent);
  if (!hex) return { pass: false, ratio: 0, min: MIN_CONTRAST, fallback: DEFAULT_OPTIONS.accent };
  const ratio = contrastRatio(hex, '#ffffff');
  if (ratio >= MIN_CONTRAST) return { pass: true, ratio, min: MIN_CONTRAST, fallback: hex };
  const n = parseInt(hex.slice(1), 16);
  let k = 1;
  let fallback = hex;
  while (contrastRatio(fallback, '#ffffff') < MIN_CONTRAST && k > 0) {
    k -= 0.05;
    fallback = '#' + [n >> 16, (n >> 8) & 255, n & 255]
      .map((c) => Math.round(c * k).toString(16).padStart(2, '0')).join('');
  }
  return { pass: false, ratio, min: MIN_CONTRAST, fallback };
}

/** Global default plus an optional override. Invalid override fields fall back to the global value. */
export function mergeOptions(globalOpts, override) {
  const g = normalizeOptions(globalOpts);
  if (!override || typeof override !== 'object') return g;
  const o = normalizeOptions(override);
  const has = (k) => override[k] !== undefined;
  const sec = override.sections && typeof override.sections === 'object' ? override.sections : {};
  return {
    theme: has('theme') && o.theme === override.theme ? o.theme : g.theme,
    accent: canonHex(override.accent) ? o.accent : g.accent,
    font: Object.hasOwn(FONTS, override.font) ? o.font : g.font,
    pageSize: PAGE_SIZES.includes(override.pageSize) ? o.pageSize : g.pageSize,
    sections: {
      // Order: the override's valid ids first, the rest keep the global order.
      order: Array.isArray(sec.order)
        ? [...cleanIds(sec.order), ...g.sections.order.filter((id) => !cleanIds(sec.order).includes(id))]
        : g.sections.order,
      hidden: Array.isArray(sec.hidden) ? cleanIds(sec.hidden) : g.sections.hidden,
    },
  };
}

/** Options for one source: the global default, overridden by version.builder when present. */
export function effectiveOptions(globalOpts, version) {
  return mergeOptions(globalOpts, version?.builder);
}

export async function loadOptions(store = defaultStore) {
  return normalizeOptions(await store.get(STORAGE_KEY, null));
}

/** Normalizes, stores, and returns what was stored. */
export async function saveOptions(store = defaultStore, options) {
  const clean = normalizeOptions(options);
  await store.set(STORAGE_KEY, clean);
  return clean;
}

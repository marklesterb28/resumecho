// Builds the store upload zips for Chrome and Edge from extension/, after checking the manifest.
//   node tools/build-store.mjs          -> dist/resumecho-{chrome,edge,firefox}-<version>.zip
//   node tools/build-store.mjs --check  -> only validate the manifest and list what would be zipped
// Uses only Node's built-ins. Also builds the Firefox zip with the full manifest (gecko id, background.scripts).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const extDir = join(root, 'extension');
const distDir = join(root, 'dist');
const checkOnly = process.argv.includes('--check');

// Files that never ship: dev leftovers, tests, source maps, OS junk, notes.
const EXCLUDE = [/(^|\/)\.DS_Store$/, /(^|\/)Thumbs\.db$/i, /\.map$/, /\.test\.js$/, /\.md$/i, /(^|\/)\.[^/]+$/, /~$/, /\.bak$/];
const KNOWN_PERMS = new Set(['storage', 'activeTab', 'scripting', 'alarms', 'notifications', 'tabs', 'downloads', 'contextMenus']);

export function checkManifest(m, dir = extDir) {
  const errors = [];
  const need = (c, msg) => { if (!c) errors.push(msg); };
  need(m.manifest_version === 3, 'manifest_version must be 3');
  need(typeof m.name === 'string' && m.name.length > 0 && m.name.length <= 75, 'name is required, at most 75 characters');
  need(!/prototype|beta|test/i.test(m.name || ''), 'name still says prototype/beta/test');
  need(/^\d+(\.\d+){0,3}$/.test(m.version || ''), 'version must be 1 to 4 dot-separated numbers');
  need(typeof m.description === 'string' && m.description.length > 0 && m.description.length <= 132, 'description is required, at most 132 characters (store limit)');
  for (const p of [...(m.permissions || []), ...(m.optional_permissions || [])]) need(KNOWN_PERMS.has(p), `unexpected permission "${p}"`);
  for (const o of m.optional_host_permissions || []) need(/^(\*|https?):\/\/[^/]+\/\*$/.test(o), `odd host pattern "${o}"`);
  need(!m.host_permissions?.length && !m.content_scripts?.length, 'host_permissions/content_scripts present: the product promise is optional, user-granted sites only');
  need(!/<all_urls>|\*:\/\/\*\/\*/.test(JSON.stringify(m)), 'a match-everything host pattern is present');
  const files = [m.background?.service_worker, m.action?.default_popup, m.options_ui?.page,
    ...Object.values(m.icons || {}), ...Object.values(m.action?.default_icon || {})].filter(Boolean);
  for (const f of files) need(existsSync(join(dir, f)), `manifest points at missing file ${f}`);
  for (const s of [16, 32, 48, 128]) need(m.icons?.[s], `icon ${s} missing`);
  return errors;
}

/** The manifest the Chrome/Edge stores get: Firefox-only keys removed so the browsers show no warnings. */
export function storeManifest(m) {
  const out = structuredClone(m);
  delete out.browser_specific_settings;
  if (out.background) delete out.background.scripts;
  return out;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Minimal zip writer (deflate, fixed timestamp so the same input gives the same zip). */
export function makeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  const dosTime = 0, dosDate = (46 << 9) | (1 << 5) | 1; // 2026-01-01
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

if (import.meta.url === new URL(process.argv[1], 'file:///').href || process.argv[1]?.endsWith('build-store.mjs')) {
  const manifest = JSON.parse(readFileSync(join(extDir, 'manifest.json'), 'utf8'));
  const errors = checkManifest(manifest);
  if (errors.length) { console.error('Manifest check failed:\n - ' + errors.join('\n - ')); process.exit(1); }
  console.log(`Manifest OK: ${manifest.name} v${manifest.version}`);

  const files = walk(extDir).map((p) => ({ p, rel: relative(extDir, p).split(sep).join('/') }))
    .filter(({ rel }) => !EXCLUDE.some((re) => re.test(rel))).sort((a, b) => (a.rel < b.rel ? -1 : 1));
  const skipped = walk(extDir).length - files.length;
  const entries = files.map(({ p, rel }) => ({
    name: rel,
    data: rel === 'manifest.json' ? Buffer.from(JSON.stringify(storeManifest(manifest), null, 2) + '\n') : readFileSync(p),
  }));
  const bytes = entries.reduce((n, e) => n + e.data.length, 0);
  console.log(`${entries.length} files (${(bytes / 1048576).toFixed(1)} MB unpacked), ${skipped} left out.`);
  if (checkOnly) process.exit(0);

  mkdirSync(distDir, { recursive: true });
  const zip = makeZip(entries);
  // Firefox keeps the full manifest (gecko id, background.scripts).
  const ffEntries = entries.map((e) => e.name === 'manifest.json' ? { name: e.name, data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n') } : e);
  const ffOut = join(distDir, `resumecho-firefox-${manifest.version}.zip`);
  writeFileSync(ffOut, makeZip(ffEntries));
  console.log(`${relative(root, ffOut)} (${(statSync(ffOut).size / 1048576).toFixed(1)} MB)`);
  for (const target of ['chrome', 'edge']) {
    const out = join(distDir, `resumecho-${target}-${manifest.version}.zip`);
    writeFileSync(out, zip);
    console.log(`${relative(root, out)} (${(statSync(out).size / 1048576).toFixed(1)} MB)`);
  }
}

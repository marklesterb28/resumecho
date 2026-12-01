// A tiny stand-in for the browser's DOM, for tests only: parses simple HTML and answers
// querySelector for the selector forms used in site-notes.js job data:
//   tag, .class, #id, [attr], [attr="v"], [attr*="v"], and those joined (h1.title) or nested with a space.
// It exists so the job-page fixtures can be tested without a browser or a DOM library.
const VOID = new Set(['meta', 'link', 'br', 'hr', 'img', 'input']);

export function parseHTML(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let cur = root;
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  const re = /<\/?([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (let m; (m = re.exec(html));) {
    if (m[3] !== undefined) { cur.children.push({ text: m[3].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ') }); continue; }
    const tag = m[1].toLowerCase();
    if (m[0].startsWith('</')) {
      for (let n = cur; n.parent; n = n.parent) if (n.tag === tag) { cur = n.parent; break; }
      continue;
    }
    const attrs = {};
    for (const a of m[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    const node = { tag, attrs, children: [], parent: cur };
    cur.children.push(node);
    if (!VOID.has(tag) && !m[0].endsWith('/>')) cur = node;
  }
  return makeDoc(root);
}

const textOf = (n) => (n.text !== undefined ? n.text : n.children.map(textOf).join(''));
const all = (n) => n.children.flatMap((c) => (c.tag ? [c, ...all(c)] : []));

function compound(sel) {
  const checks = [];
  const re = /^([a-zA-Z][\w-]*)|\.([\w-]+)|#([\w-]+)|\[([\w:-]+)(?:(\*?)=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/y;
  let i = 0;
  while (i < sel.length) {
    re.lastIndex = i;
    const m = re.exec(sel);
    if (!m) throw new Error(`mini-dom cannot read selector "${sel}"`);
    i = re.lastIndex;
    if (m[1]) checks.push((n) => n.tag === m[1].toLowerCase());
    else if (m[2]) checks.push((n) => (n.attrs.class || '').split(/\s+/).includes(m[2]));
    else if (m[3]) checks.push((n) => n.attrs.id === m[3]);
    else { const v = m[6] ?? m[7] ?? m[8]; const sub = m[5] === '*'; checks.push((n) => (v === undefined ? m[4] in n.attrs : sub ? String(n.attrs[m[4]] ?? '').includes(v) : n.attrs[m[4]] === v)); }
  }
  return (n) => checks.every((c) => c(n));
}

function matches(node, parts) {
  if (!parts[parts.length - 1](node)) return false;
  let at = parts.length - 2;
  for (let p = node.parent; p && at >= 0; p = p.parent) if (parts[at](p)) at--;
  return at < 0;
}

function wrap(n) {
  return { tagName: n.tag.toUpperCase(), textContent: textOf(n), innerText: textOf(n), getAttribute: (a) => (a in n.attrs ? n.attrs[a] : null) };
}

function makeDoc(root) {
  const find = (sel) => {
    const parts = sel.trim().split(/\s+/).map(compound);
    return all(root).filter((n) => matches(n, parts));
  };
  const titleEl = all(root).find((n) => n.tag === 'title');
  return {
    title: titleEl ? textOf(titleEl) : '',
    querySelector: (sel) => { const r = find(sel)[0]; return r ? wrap(r) : null; },
    querySelectorAll: (sel) => find(sel).map(wrap),
  };
}

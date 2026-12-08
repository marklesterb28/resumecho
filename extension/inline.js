// Inline Fill button, like a password manager's: when you click into a profile field that
// Resumecho recognises, a small ⇄ button appears at the field's right edge. Clicking it lists
// the matching fields from your profile, each with Fill (or Copy on copy-only sites).
//
// Runs only on the sites you turned on (Sync tab), after lib/fill-core.js. It does nothing
// until a field gets focus, reads nothing from the page except that field's labels, and never
// presses Save. Its UI lives in a closed shadow root so the site's styles cannot change it and
// the page's scripts cannot read it. Profile text reaches the page only when you press Fill.
(() => {
  if (globalThis.__resumechoInline || !globalThis.ResumechoFill) return;
  globalThis.__resumechoInline = true;
  const F = globalThis.ResumechoFill;

  // ---- data from the background worker (fresh at most every few seconds) ----
  let data = null;
  let dataAt = 0;
  async function load() {
    if (data && Date.now() - dataAt < 4000) return data;
    try {
      data = await chrome.runtime.sendMessage({ type: 'resumecho:fields', url: location.href });
    } catch {
      data = { ok: false, reason: 'extension-reloaded' }; // the extension was updated: reload the page
    }
    dataAt = Date.now();
    return data;
  }

  // ---- UI ----
  const host = document.createElement('resumecho-fill');
  // The container takes no clicks and has no size; only the visible button and menu do, so it
  // can never sit invisibly over another extension's list (KeePassXC, Bitwarden) or the page.
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { all: initial; }
    * { box-sizing: border-box; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .btn, .menu { pointer-events: auto; }
    /* Phosphor terminal look (same on every site and in light or dark mode, so it is always recognisable) */
    .btn { position: fixed; width: 22px; height: 22px; border-radius: 5px; border: 1px solid #4fae74;
      background: #0a1d12; color: #8cffb2; font-size: 13px; font-weight: 700; cursor: pointer; display: none;
      align-items: center; justify-content: center; padding: 0; box-shadow: 0 1px 3px rgba(0,0,0,.35), 0 0 6px rgba(140,255,178,.25); }
    .btn:hover, .btn:focus-visible { background: #12301f; outline: 2px solid #8cffb2; outline-offset: 1px; }
    .menu { position: fixed; width: 340px; max-height: 360px; overflow: auto; display: none; background: #0a1d12; color: #d9f7e4;
      border: 1px solid #1f4a31; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.35); padding: 6px; }
    .head { display: flex; align-items: center; gap: 6px; padding: 4px 6px 6px; border-bottom: 1px solid #1f4a31; margin-bottom: 4px; }
    .head strong { flex: 1; color: #8cffb2; }
    .row { padding: 6px; border-radius: 6px; }
    .row:hover { background: #12301f; }
    .top { display: flex; align-items: center; gap: 6px; }
    .name { flex: 1; font-weight: 600; }
    .meta { color: #86b898; font-size: 12px; }
    .prev { color: #b9dcc6; font-size: 12px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chip { font-size: 11px; padding: 0 6px; border-radius: 999px; background: #2e2410; color: #ffb02e; }
    .chip.bad { background: #33170f; color: #ff7a5c; }
    button.act { border: 1px solid #2f6b47; background: #04110a; color: #d9f7e4; border-radius: 6px; padding: 2px 10px; cursor: pointer; }
    button.act.primary { background: #8cffb2; border-color: #4fae74; color: #04110a; }
    button.act:focus-visible { outline: 2px solid #8cffb2; }
    button.act:disabled { opacity: .45; cursor: default; }
    .note { margin: 6px; padding: 6px 8px; border-radius: 6px; background: #12301f; color: #8cffb2; font-size: 12px; }
    .note.warn { background: #2e2410; color: #ffb02e; }
    .note.bad { background: #33170f; color: #ff7a5c; }
    .whole { display: flex; align-items: center; gap: 6px; padding: 6px; margin-bottom: 4px; border-bottom: 1px solid #1f4a31; flex-wrap: wrap; }
    .whole .name { flex: 1 1 100%; }
    .whole select { flex: 1; min-width: 0; font-size: 12px; padding: 2px; border: 1px solid #2f6b47; border-radius: 6px; background: #04110a; color: inherit; }
    .foot { color: #86b898; font-size: 12px; padding: 6px; border-top: 1px solid #1f4a31; margin-top: 4px; }
    .link { color: #8cffb2; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
  </style>
  <button class="btn" type="button" title="Resumecho: fill this field" aria-label="Resumecho: fill this field">⇄</button>
  <div class="menu" role="dialog" aria-label="Resumecho"></div>`;
  const btn = root.querySelector('.btn');
  const menu = root.querySelector('.menu');

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return n;
  };
  // Keep focus in the page field while using the button and menu.
  for (const n of [btn, menu]) n.addEventListener('mousedown', (e) => { if (e.target.tagName !== 'BUTTON' || n === btn) e.preventDefault(); });

  let field = null;     // the page field the button belongs to
  let options = [];     // profile fields that fit it
  let menuOpen = false;

  function place() {
    if (!field || !field.isConnected) return hide();
    const r = field.getBoundingClientRect();
    if (!r.width || !r.height) return hide(); // the field is gone (its dialog closed)
    if (r.bottom < 0 || r.top > innerHeight) { btn.style.display = 'none'; return; } // scrolled away
    // A field inside an open modal dialog (LinkedIn's editors) or popover is drawn in the
    // browser's top layer, above anything else on the page, and the rest of the page is made
    // inert there. So the button must live inside that dialog to be seen and clicked.
    const layer = layerFor(field);
    if (host.parentNode !== layer) layer.append(host);
    const tall = r.height > 48;
    const top = Math.max(4, tall ? r.top + 6 : r.top + (r.height - 22) / 2);
    const left = Math.max(4, freeSlot(r, top));
    btn.style.display = 'flex';
    // position:fixed is relative to the window unless an ancestor (a dialog with a transform)
    // says otherwise: measure where the button landed and correct for the difference.
    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;
    const b = btn.getBoundingClientRect();
    const dx = b.left - left, dy = b.top - top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) { btn.style.left = `${left - dx}px`; btn.style.top = `${top - dy}px`; }
    if (menuOpen) {
      const w = 340;
      menu.style.left = `${Math.min(Math.max(8, r.right - w), innerWidth - w - 8) - dx}px`;
      const below = top + 28;
      const h = Math.min(360, menu.scrollHeight || 360);
      menu.style.top = `${(below + h > innerHeight - 8 ? Math.max(8, top - h - 6) : below) - dy}px`;
    }
  }

  // Dialogs built by the site's own script (OnlineJobs.ph, React UI kits) close as soon as a
  // click or focus lands outside them, and our button lives outside: so put it inside the dialog.
  // Only when the dialog has no transform or filter, which would pull our fixed position with it.
  function scriptDialog(d) {
    if (!d || !d.isConnected || !d.getClientRects().length) return null;
    for (let e = d; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.transform !== 'none' || cs.filter !== 'none' || /paint|layout|strict|content/.test(cs.contain)) return null;
    }
    return d;
  }

  function layerFor(el) {
    const d = el.closest('dialog');
    if (d && d.open) return d;
    const p = el.closest('[popover]');
    try { if (p && p.matches(':popover-open')) return p; } catch { /* older browser: no popovers */ }
    return scriptDialog(el.closest('[role="dialog"], [aria-modal="true"]')) || document.documentElement;
  }

  // Password managers (Bitwarden, KeePassXC-Browser, 1Password, LastPass, Proton Pass,
  // Dashlane) and sites' own clear buttons also sit at a field's right edge. Before taking a
  // spot, look at what is there: if anything other than the field (or what holds it) is on top,
  // step one button-width left. Up to four spots, never past the middle of the field.
  const SLOT = 26;
  function freeSlot(r, top) {
    const first = r.right - 28;
    const last = Math.max(r.left + r.width / 2, first - 3 * SLOT);
    for (let left = first; left >= last; left -= SLOT) {
      const hit = document.elementsFromPoint(left + 11, top + 11).find((n) => n !== host);
      if (!hit || hit === field || field.contains(hit) || hit.contains(field)) return left;
    }
    return first; // everything taken: fall back to the edge
  }

  // Other fillers add their icons a moment after the field gets focus: check the spot again.
  let replaceTimers = [];
  function placeSoon() {
    replaceTimers.forEach(clearTimeout);
    replaceTimers = [150, 600, 1500].map((ms) => setTimeout(() => { if (field) place(); }, ms));
  }

  function hide() {
    undo = null;
    formUndo = false;
    formPick = null;
    btn.style.display = 'none';
    closeMenu();
    field = null;
    // Do not stay inside the site's dialog (its own code manages that part of the page).
    if (host.parentNode && host.parentNode !== document.documentElement) document.documentElement.append(host);
  }

  function closeMenu() {
    menuOpen = false;
    menu.style.display = 'none';
    btn.setAttribute('aria-expanded', 'false');
  }

  function optionsFor(d, types, el) {
    const out = [];
    for (const t of types) for (const f of d.fields) if (f.fill === t && !out.includes(f)) out.push(f);
    // A "Summary" or "Overview" box also fits the role descriptions' labels. When the open form
    // has no job title or company box, it is not a role form: offer the page-wide fields only.
    try {
      const form = F.describeForm(d.fields, d.finders, { anchor: el });
      const roleForm = form.candidates.some((c) => c.id.includes(':') && c.fields.some((x) => x.label === 'Title' || x.label === 'Company'));
      const pageWide = out.filter((f) => !f.key.includes(':'));
      if (!roleForm && pageWide.length) return pageWide;
    } catch { /* keep every option */ }
    return out;
  }

  function drawMenu(note) {
    const d = data;
    const changed = new Set(d.changed || []);
    const fillMode = d.mode === 'fill' || d.mode === 'auto'; // level A fills too; its Run button is on the guided-run bar
    menu.replaceChildren(...[
      el('div', { class: 'head' }, el('strong', {}, `⇄ Resumecho · ${d.site.name}`),
        el('button', { class: 'link', type: 'button', onclick: () => chrome.runtime.sendMessage({ type: 'resumecho:open-app' }) }, 'Open app')),
      fillMode ? wholeRow() : null,
      note || null,
      options.map((f) => {
        const limit = f.limit ? ` / ${Number(f.limit).toLocaleString()}` : '';
        return el('div', { class: 'row' },
          el('div', { class: 'top' },
            el('span', { class: 'name' }, f.group === f.label ? f.label : `${f.group} · ${f.label}`),
            changed.has(f.key) ? el('span', { class: 'chip' }, 'changed') : null,
            f.over ? el('span', { class: 'chip bad' }, `${f.over} over`) : null,
            // After a fill, this field's Fill button turns into Undo, which puts back what was there.
            fillMode && undo?.key === f.key
              ? el('button', { class: 'act', type: 'button', title: 'Put back the text the field had before Fill', onclick: () => doUndo() }, 'Undo')
              : fillMode ? el('button', { class: 'act primary', type: 'button', onclick: () => doFill(f) }, 'Fill') : null,
            el('button', { class: 'act', type: 'button', onclick: () => doCopy(f) }, 'Copy')),
          el('div', { class: 'meta' }, `${String(f.value).length.toLocaleString()}${limit} characters`),
          el('div', { class: 'prev' }, String(f.value).replace(/\s+/g, ' ').slice(0, 120)));
      }),
      el('div', { class: 'foot' }, fillMode
        ? 'Fill puts the text in this field only. Check it, then press Save on the page yourself.'
        : 'Copy-only on this site: copy, then paste into the field. (Change it on the Sync tab.)'),
    ].flat().filter(Boolean));
  }

  // ---- Fill whole form: every recognised field of the form this field is in ----
  let formUndo = false; // the last whole-form fill can be undone
  let formPick = null;  // the entry the user picked when several fit
  function wholeRow() {
    let plan;
    try { plan = F.describeForm(data.fields, data.finders, { anchor: field }); } catch { return null; }
    if (!formUndo && (!plan.ok || plan.candidates[0].fields.length < 2)) return null; // one field: the rows below do it
    if (formUndo) {
      return el('div', { class: 'whole' }, el('span', { class: 'name' }, 'Whole form'),
        el('button', { class: 'act', type: 'button', title: 'Put back what every field held before', onclick: () => doUndoForm() }, 'Undo whole form'));
    }
    const cands = plan.candidates.filter((c) => c.fields.length > 0);
    if (formPick != null && !cands.some((c) => c.id === formPick)) formPick = null;
    const pick = formPick ?? (plan.ambiguous ? null : cands[0].id);
    const sel = el('select', { 'aria-label': 'Which profile entry this form is for', onchange: (e) => { formPick = e.target.value === '-' ? null : e.target.value; drawMenu(); } },
      plan.ambiguous && pick == null ? el('option', { value: '-' }, 'Pick which entry this form is for…') : null,
      cands.map((c) => el('option', { value: c.id, selected: c.id === pick ? 'selected' : false }, `${c.label} (${c.fields.length} field${c.fields.length === 1 ? '' : 's'})`)));
    const chosen = cands.find((c) => c.id === pick);
    return el('div', { class: 'whole' },
      el('span', { class: 'name' }, 'Whole form'),
      sel,
      el('button', { class: 'act primary', type: 'button', disabled: chosen ? false : 'disabled',
        title: chosen ? chosen.fields.map((f) => `${f.page} ← ${f.label}${f.same ? ' (already matches)' : ''}`).join('\n') : 'Pick an entry first',
        onclick: () => doFillForm(pick) }, chosen ? `Fill ${chosen.toFill}` : 'Fill'));
  }

  function doFillForm(id) {
    const anchor = field;
    let res;
    try { res = F.fillForm(data.fields, data.finders, { anchor, id }); } catch (e) { res = { ok: false, reason: `Could not fill: ${e.message}. Use the rows below or Copy.` }; }
    formUndo = !!res.canUndo;
    undo = null;
    field = anchor; // focus moved through the form; keep the menu on the field it was opened from
    drawMenu(el('div', { class: res.ok ? (res.warn ? 'note warn' : 'note') : 'note bad', role: 'status' }, res.ok ? res.note : res.reason));
    place();
  }

  function doUndoForm() {
    const anchor = field;
    let res;
    try { res = F.undoForm(); } catch (e) { res = { ok: false, reason: `Could not undo: ${e.message}. Use Cancel on the site.` }; }
    formUndo = false;
    field = anchor;
    drawMenu(el('div', { class: res.ok ? 'note' : 'note bad', role: 'status' }, res.ok ? res.note : res.reason));
    place();
  }

  function openMenu() {
    if (!field || !data?.ok) return;
    menuOpen = true;
    drawMenu();
    menu.style.display = 'block';
    btn.setAttribute('aria-expanded', 'true');
    place();
    menu.querySelector('button.act')?.focus({ preventScroll: true });
  }

  // What the field held before the last Fill, so Undo can put it back: { key, target, before }.
  // Only the latest fill can be undone, and only while the menu stays on the same field.
  let undo = null;
  const textOf = (t) => (t.isContentEditable ? t.innerText : t.value) ?? '';

  function doFill(f) {
    const target = field;
    const root = F.editableRoot(target);
    const before = textOf(root);
    const beforeHtml = root.isContentEditable ? root.innerHTML : null; // keeps blank lines exactly
    let res;
    try { res = F.fillInPage(f.value, [], { target }); } catch (e) { res = { ok: false, reason: `Could not fill: ${e.message}. Use Copy instead.` }; }
    undo = res.ok ? { key: f.key, target, before, beforeHtml } : null;
    const cls = res.ok ? (res.readBackOk ? 'note' : 'note warn') : 'note bad';
    drawMenu(el('div', { class: cls, role: 'status' }, res.ok ? `${res.note} Undo puts back what was there.` : res.reason));
    field = target; // fill blurs the field; keep the menu with it so the note stays readable
    place();
  }

  function doUndo() {
    if (!undo || undo.target !== field) return;
    const { target, before, beforeHtml } = undo;
    let res;
    // An empty field is put back by filling it with nothing (selectAll + delete, or value = '').
    // A rich-text field gets its old markup back, so blank lines between paragraphs survive.
    try {
      if (beforeHtml && beforeHtml.trim() && target.isContentEditable) {
        target.focus();
        document.execCommand('selectAll', false);
        res = document.execCommand('insertHTML', false, beforeHtml) ? { ok: true } : null;
        target.blur();
      }
      res = res || F.fillInPage(before.replace(/\n$/, ''), [], { target });
    } catch (e) { res = { ok: false, reason: `Could not undo: ${e.message}. Use Ctrl+Z in the field, or Cancel on the site.` }; }
    undo = null;
    drawMenu(el('div', { class: res.ok ? 'note' : 'note bad', role: 'status' }, res.ok
      ? 'Undone: the field has its earlier text back. Nothing was saved.'
      : res.reason));
    field = target;
    place();
  }

  async function doCopy(f) {
    let ok = true;
    try { await navigator.clipboard.writeText(f.value); } catch { ok = false; }
    drawMenu(el('div', { class: ok ? 'note' : 'note bad', role: 'status' }, ok ? `Copied ${f.label}. Paste it into the field.` : 'The browser blocked copying here. Use Copy in the toolbar popup.'));
  }

  btn.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));

  async function onFocus(target) {
    const t = F.editableRoot(target);
    if (!F.isEditable(t) || F.isSearchBox(t)) { if (!menuOpen) hide(); return; }
    if (t === field) return;
    const d = await load();
    if (!d?.ok) return;
    const types = F.fieldTypes(t, d.finders);
    const opts = optionsFor(d, types, t);
    if (!opts.length) { if (!menuOpen) hide(); return; }
    closeMenu();
    undo = null;
    formUndo = false;
    formPick = null;
    field = t;
    options = opts;
    place();
    placeSoon();
  }

  document.addEventListener('focusin', (e) => {
    const path = e.composedPath();
    if (path.includes(host)) return; // focus moved into our own button or menu
    if (F.isBusy()) return; // Fill whole form is moving through the fields
    const t = path[0];
    // Focus went elsewhere on the page (a click, or Tab): close the menu of the previous field.
    if (menuOpen && F.editableRoot(t) !== field) closeMenu();
    onFocus(t);
  }, true);

  // Clicking somewhere that takes no focus moves focus to the page body without a focusin.
  document.addEventListener('focusout', (e) => {
    if (e.composedPath()[0] !== field || F.isBusy()) return;
    setTimeout(() => {
      const a = document.activeElement;
      if (!menuOpen && a !== host && !host.contains(a) && F.editableRoot(a) !== field) hide();
    }, 150);
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (e.composedPath().includes(host)) return;
    if (menuOpen && !e.composedPath().includes(field)) closeMenu();
  }, true);

  document.addEventListener('keydown', (e) => {
    // Escape closes our menu only, not the site's editor dialog underneath it.
    if (e.key === 'Escape' && menuOpen) { e.preventDefault(); e.stopPropagation(); closeMenu(); field?.focus(); }
  }, true);

  let raf = 0;
  const schedule = () => { if (field && !raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); };
  addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);

  // ---- Guided run bar ----
  // While a guided run is on and its current step is on this site, a small bar in the corner
  // says which form to open, fills that entry with one click, and takes "Saved" or "Skip".
  // It has its own element so it can follow the site's modal editor into the top layer.
  const barHost = document.createElement('resumecho-run');
  barHost.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const barRoot = barHost.attachShadow({ mode: 'closed' });
  barRoot.innerHTML = `<style>
    * { box-sizing: border-box; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .bar { pointer-events: auto; position: fixed; right: 16px; bottom: 16px; width: 330px; display: none; background: #0a1d12; color: #d9f7e4;
      border: 1px solid #4fae74; border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,.35), 0 0 10px rgba(140,255,178,.15); padding: 10px; }
    .t { font-weight: 700; margin-bottom: 2px; color: #8cffb2; } .s { color: #b9dcc6; font-size: 12px; margin: 4px 0 8px; }
    .row { display: flex; gap: 6px; flex-wrap: wrap; }
    button { border: 1px solid #2f6b47; background: #04110a; color: #d9f7e4; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
    button.primary { background: #8cffb2; border-color: #4fae74; color: #04110a; }
    button:focus-visible { outline: 2px solid #8cffb2; }
    .note { margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: #12301f; color: #8cffb2; font-size: 12px; }
    .note.warn { background: #2e2410; color: #ffb02e; } .note.bad { background: #33170f; color: #ff7a5c; }
    /* Spotlight: the button to click stays bright inside a pulsing ring, the rest of the page dims.
       It takes no clicks, so the click goes straight to the site's button. */
    .ring { position: fixed; display: none; pointer-events: none; border: 3px solid #f59e0b; border-radius: 10px;
      box-shadow: 0 0 0 4px rgba(245,158,11,.45), 0 0 0 100vmax rgba(15,23,42,.55); animation: pulse 1.2s ease-in-out infinite; }
    .tip { position: fixed; display: none; pointer-events: none; background: #f59e0b; color: #111827; font-weight: 700;
      font-size: 13px; padding: 4px 10px; border-radius: 6px; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
    .tip::after { content: ''; position: absolute; left: 50%; margin-left: -7px; border: 7px solid transparent; }
    .tip.above::after { top: 100%; border-top-color: #f59e0b; }
    .tip.below::after { bottom: 100%; border-bottom-color: #f59e0b; }
    @keyframes pulse { 50% { box-shadow: 0 0 0 10px rgba(245,158,11,.2), 0 0 0 100vmax rgba(15,23,42,.55); } }
    @media (prefers-reduced-motion: reduce) { .ring { animation: none; } }
  </style><div class="ring"></div><div class="tip" aria-hidden="true">Click here</div><div class="bar" role="region" aria-label="Resumecho guided run"></div>`;
  const bar = barRoot.querySelector('.bar');
  const ring = barRoot.querySelector('.ring');
  const tip = barRoot.querySelector('.tip');
  let run = null;
  let barNote = null;
  let barUndo = false;
  let actedHere = false; // Saved/Skip was pressed on this page: keep showing where to go next

  const step = () => (run && !run.finished ? run.steps[run.index] : null);
  const modalLayer = () => {
    const open = [...document.querySelectorAll('dialog[open]')].filter((d) => { try { return d.matches(':modal'); } catch { return false; } });
    const own = [...document.querySelectorAll('[aria-modal="true"], [role="dialog"]')]
      .filter((d) => { const r = d.getBoundingClientRect(); return r.width > 200 && r.height > 120 && scriptDialog(d); });
    return open[open.length - 1] || own[own.length - 1] || document.documentElement;
  };
  function keepBarReachable() {
    if (bar.style.display === 'none') return;
    const layer = modalLayer();
    if (barHost.parentNode !== layer) layer.append(barHost);
  }
  setInterval(keepBarReachable, 700);

  // ---- "Click here": spotlight the site's own button that opens this step's form ----
  // Sites do not always use our names ("Intro" is LinkedIn's pencil next to your name), so the
  // bar looks for the page's Edit buttons and links and picks the one whose name shares the most
  // words with the step ("Edit Helpdesk Engineer at Kalutasan" for that role). If the form's
  // own button is not on this page, it points at the section instead ("Show all experiences").
  const SECTION = { work: /experience|employment|work history/i, project: /project/i, cert: /licen[cs]e|certific/i,
    education: /education/i, Skills: /skill/i, Languages: /language/i };
  const STOP = new Set(['the', 'and', 'for', 'with', 'inc', 'llc', 'ltd', 'corp', 'company', 'contracted', 'through']);
  const wordsOf = (t) => String(t || '').toLowerCase().split(/[^a-z0-9+#]+/).filter((x) => x.length > 2 && !STOP.has(x))
    .map((x) => (x.length > 4 ? x.replace(/(?<!s)s$/, '') : x)); // skills = skill, experiences = experience
  const nameOf = (n) => (n.getAttribute('aria-label') || n.getAttribute('title') || n.innerText || '').replace(/\s+/g, ' ').trim();
  const VERB = /^(edit|update|change|show all|see all|view all)\s+/i;
  // Site settings that only look like profile sections (LinkedIn's "Edit profile language" is the
  // interface language, not your Languages section).
  const NOT_A_FORM = /profile language|public profile|background image|default activity|cover photo|profile photo|settings/i;
  // Section words say which list an entry is in, not which entry: they only point at the section.
  const SECTION_WORDS = new Set(['experience', 'project', 'licence', 'license', 'certification', 'education', 'skill', 'language', 'position', 'role']);

  // Words of the step found in the card around a button (the largest ancestor that holds no other
  // Edit button), beyond those already in the button's own name.
  function contextHits(n, want, shared) {
    let card = null;
    for (let e = n.parentElement, i = 0; e && e !== document.body && i < 8; e = e.parentElement, i++) {
      const edits = [...e.querySelectorAll('a[href], button, [role="button"]')].filter((b) => /^(edit|update|change)\b/i.test(nameOf(b)));
      if (edits.length > 1) break;
      card = e;
    }
    if (!card) return 0;
    const seen = new Set(shared);
    return new Set(wordsOf(card.innerText).filter((x) => want.has(x) && !seen.has(x))).size;
  }

  function findOpener(st) {
    const want = new Set(wordsOf(st.group));
    const kind = st.entry ? st.entry.split(':')[0] : st.group.split(/[\s(]/)[0];
    const first = st.group.split(/[\s(|]/)[0].replace(/[^\w]/g, '') || 'x^';
    const section = SECTION[kind] || new RegExp(first, 'i');
    let best = null;
    for (const n of document.querySelectorAll('a[href], button, [role="button"]')) {
      const name = nameOf(n);
      if (!name || name.length > 160) continue;
      const edit = /^(edit|update|change)\b/i.test(name);
      const open = /^(show all|see all|view all)\b/i.test(name);
      if ((!edit && !open) || NOT_A_FORM.test(name)) continue;
      const rect = n.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(n).visibility === 'hidden') continue;
      const shared = wordsOf(name.replace(VERB, '')).filter((x) => want.has(x));
      // A page-wide form (Intro, About, Skills) is named by its section word; an entry by its own words.
      const hits = (st.entry ? shared.filter((x) => !SECTION_WORDS.has(x)) : shared).length;
      // The form's own button beats its section's; an Edit beats a Show all.
      let score = hits ? 100 + hits * 10 + (edit ? 5 : 0) : section.test(name) ? (edit ? 3 : 2) : 0;
      // Same-named buttons (Jobstreet: four "Edit Technical Support Representative"): the text
      // beside each one (its company) breaks the tie, never outweighing a word in the name.
      if (hits && st.entry) score += Math.min(9, contextHits(n, want, shared));
      if (score && (!best || score > best.score)) best = { el: n, name, score, exact: hits > 0 };
    }
    return best;
  }

  let target = null;
  let rafId = 0;
  function pointAt(n) {
    if (n === target) return;
    target = n;
    cancelAnimationFrame(rafId);
    if (!n) { ring.style.display = 'none'; tip.style.display = 'none'; return; }
    const r0 = n.getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > innerHeight) n.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const follow = () => {
      if (!target || !target.isConnected) return pointAt(null);
      const r = target.getBoundingClientRect();
      ring.style.cssText = `display:block;left:${r.left - 6}px;top:${r.top - 6}px;width:${r.width + 12}px;height:${r.height + 12}px;`;
      const above = r.top > 48;
      tip.className = `tip ${above ? 'above' : 'below'}`;
      tip.style.display = 'block';
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.min(Math.max(4, r.left + r.width / 2 - tw / 2), innerWidth - tw - 4)}px`;
      tip.style.top = `${above ? r.top - 42 : r.bottom + 16}px`;
      rafId = requestAnimationFrame(follow);
    };
    follow();
  }

  // Is this step's form open on the page now? (Fill whole form would find its entry.)
  const formOpen = (st) => {
    try { return F.describeForm(data.fields, data.finders, {}).candidates.some((c) => c.id === st.entry); } catch { return false; }
  };
  let lastWhere = '';
  function whereNow(st) {
    if (st.removed || !data?.ok) return { key: 'none' };
    if (formOpen(st)) return { key: 'open' };
    const o = findOpener(st);
    return o ? { key: `${o.exact ? 'exact' : 'section'}:${o.name}`, opener: o } : { key: 'missing' };
  }
  // Pages change under us (single-page sites, editors opening and closing): look again often.
  setInterval(() => {
    const st = step();
    if (bar.style.display === 'none' || !st || st.site !== data?.site?.id) return;
    if (whereNow(st).key !== lastWhere) drawBar();
  }, 900);

  async function runMsg(action, payload) {
    try { return await chrome.runtime.sendMessage({ type: 'resumecho:run', action, payload }); } catch { return { ok: false, note: 'The extension was updated: reload this page.' }; }
  }

  // ---- Interruptions (ticket 04): checkpoint, sign-in, discard dialog, wrong page, site error ----
  // The page is read here (url, text, a password box, whether the step's form is open); the detector
  // in lib/interrupts.js decides. On a hit the run pauses (stored, so a reload keeps it) and the bar
  // says what to do. Nothing is ever clicked or solved for the user.
  const I = globalThis.ResumechoInterrupts;
  let filled = []; // [element, value] of the fields Fill put in, to see on Continue that they still hold
  const pageNow = () => {
    const st = step();
    let formBack = false;
    try { formBack = !!st && formOpen(st); } catch { /* not readable */ }
    return {
      url: location.href,
      text: (document.body?.innerText || '').slice(0, 20000),
      signInForm: !!document.querySelector('input[type="password"]'),
      formExpected: !!st && !!st.entry && lastWhere === 'open', // the form was open before: leaving it is a wrong page
      formBack,
      valuesHold: filled.every(([e, v]) => e.isConnected && e.value === v),
    };
  };
  async function checkInterrupts() {
    const st = step();
    if (!I || !run || run.paused || !st || st.site !== data?.site?.id) return;
    const hit = I.detect(pageNow(), st.site);
    if (!hit) return;
    const res = await runMsg('pause', { interrupt: hit });
    if (res?.run) { run = res.run; drawBar(); }
  }
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) lastUrl = location.href; // every page change gets a check
    checkInterrupts();
  }, 1200);
  addEventListener('popstate', () => checkInterrupts());
  addEventListener('hashchange', () => checkInterrupts());

  async function continueRun() {
    const res = await runMsg('continue', { page: pageNow() });
    barNote = res?.note ? el('div', { class: res.ok ? 'note warn' : 'note bad', role: 'status' }, res.note) : null;
    run = res?.run ?? run;
    await drawBar();
  }

  async function drawBar() {
    const s = step();
    const here = (await load())?.site?.id;
    if (s && run.paused && s.site === here) {
      // Stopped: say what and what to do. Continue re-checks the page; Skip drops this step to by-hand; Stop ends the run.
      const p = run.paused;
      pointAt(null);
      bar.replaceChildren(...[
        el('div', { class: 't' }, `⏸ Resumecho paused · ${run.index + 1} of ${run.steps.length}`),
        el('div', {}, el('strong', {}, `${s.siteName} · ${s.group}`)),
        el('div', { class: 's', role: 'alert' }, p.message),
        el('div', { class: 'row' },
          p.changed ? null : el('button', { class: 'primary', type: 'button', onclick: continueRun }, 'Continue'),
          el('button', { class: p.changed ? 'primary' : '', type: 'button', title: 'Do this step by hand instead', onclick: () => barAct('skip') }, 'Skip this step'),
          el('button', { type: 'button', onclick: () => barAct('stop') }, 'Stop')),
        barNote,
      ].filter(Boolean));
      bar.style.display = 'block';
      return keepBarReachable();
    }
    const head = () => el('div', { class: 't' }, run?.finished ? '⇄ Resumecho guided run done' : `⇄ Resumecho guided run · ${run.index + 1} of ${run.steps.length}`);
    if (actedHere && (run?.finished || (s && s.site !== here))) pointAt(null);
    if (actedHere && run?.finished) {
      bar.replaceChildren(...[head(), barNote, el('div', { class: 's' }, 'The app has the summary.'),
        el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => barAct('stop') }, 'Close'))].filter(Boolean));
      bar.style.display = 'block';
      return keepBarReachable();
    }
    if (actedHere && s && s.site !== here) {
      // The next step is on another site: offer to go there (never navigates by itself).
      bar.replaceChildren(...[head(), barNote, el('div', { class: 's' }, `Next: ${s.siteName} · ${s.group}.`),
        el('div', { class: 'row' },
          el('button', { class: 'primary', type: 'button', onclick: () => runMsg('open') }, `Go to ${s.siteName}`),
          el('button', { type: 'button', onclick: () => barAct('stop') }, 'Stop'))].filter(Boolean));
      bar.style.display = 'block';
      return keepBarReachable();
    }
    if (!s || s.site !== here) {
      bar.style.display = 'none';
      pointAt(null);
      return;
    }
    const d = data;
    const canFill = (d.mode === 'fill' || d.mode === 'auto') && s.fillable && !s.removed;
    const canRun = d.mode === 'auto' && s.mode === 'auto' && canFill && !!globalThis.ResumechoAuto;
    if (autoBusy) { // the run is going: Stop is always there and leaves the form as it is
      pointAt(null);
      bar.replaceChildren(head(), el('div', {}, el('strong', {}, `${s.siteName} · ${s.group}`)),
        el('div', { class: 's', role: 'status' }, 'Automatic run is going. Press Stop at any time: the form stays as it is.'),
        el('div', { class: 'row' }, el('button', { class: 'primary', type: 'button', onclick: () => { autoStop = true; } }, 'Stop')));
      bar.style.display = 'block';
      return keepBarReachable();
    }
    const where = whereNow(s);
    lastWhere = where.key;
    pointAt(where.opener?.el || null);
    const then = canFill ? 'Then press Fill this form, check it and press Save on the site.' : 'Then copy each field from the toolbar button and press Save on the site.';
    const what = s.removed
      ? `Removed from your profile: delete ${s.labels.join(', ')} here by hand.`
      : where.key === 'open' ? `The form is open (${s.labels.join(', ')}). ${canFill ? 'Press Fill this form, check it and press Save on the site.' : 'Copy each field from the toolbar button, then press Save on the site.'}`
      : where.opener?.exact ? `Click "${where.opener.name}" (highlighted) to open the form. ${then}`
      : where.opener ? `This form's button is not on this page. Click "${where.opener.name}" (highlighted) first, then look for "${s.group}".`
      : `Find the edit button (often a pencil) for "${s.group}" on ${s.siteName}: ${s.labels.join(', ')}. ${then}`;
    bar.replaceChildren(...[
      head(),
      el('div', {}, el('strong', {}, `${s.siteName} · ${s.group}`)),
      el('div', { class: 's' }, what),
      el('div', { class: 'row' },
        canRun ? el('button', { class: 'primary', type: 'button', title: 'Fills, presses Save, checks the result, then goes on to the next form. Never presses Apply, Send or Connect.', onclick: barRun }, 'Run automatically') : null,
        canFill && !barUndo ? el('button', { class: canRun ? '' : 'primary', type: 'button', onclick: barFill }, 'Fill this form') : null,
        canFill && barUndo ? el('button', { type: 'button', onclick: barUndoFill }, 'Undo') : null,
        el('button', { class: canFill ? '' : 'primary', type: 'button', title: 'You pressed Save on the site: mark this form as synced and go to the next one', onclick: () => barAct('saved') }, 'Saved'),
        el('button', { type: 'button', onclick: () => barAct('skip') }, 'Skip'),
        el('button', { type: 'button', onclick: () => barAct('stop') }, 'Stop')),
      barNote,
    ].filter(Boolean));
    bar.style.display = 'block';
    keepBarReachable();
  }

  // ---- Automatic run (level A, ticket 07) ----
  // The user presses Run; lib/auto-page.js does fill, Save, read-back per step at human pace. The only
  // clicks are Save and, on a share prompt, Skip (allowedPress). Stop sets a flag checked before every move.
  let autoBusy = false, autoStop = false;
  const humanPause = () => new Promise((r) => setTimeout(r, 1500 + Math.random() * 2500));
  async function barRun() {
    const A = globalThis.ResumechoAuto;
    if (!A || autoBusy || run?.paused) return;
    autoBusy = true; autoStop = false; barNote = null;
    await drawBar();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const base = {
      doc: document, url: () => location.href, sleep, pace: humanPause,
      stopped: () => autoStop,
      interrupt: () => (I ? I.detect(pageNow(), step().site) : null),
      fillEntry: async (s) => {
        const res = F.fillForm(data.fields, data.finders, { id: s.entry });
        filled = res.ok ? [...document.querySelectorAll('input:not([type=password]):not([type=hidden]), textarea')].filter((e) => e.value).map((e) => [e, e.value]) : [];
        return res.ok ? { ok: true } : { ok: false, reason: res.reason };
      },
      // Read back: a form still open must still hold what was put in; a closed form must show the entry's
      // first value somewhere on the page (a list renders late, so look again a few times).
      checkEntry: async () => {
        if (filled.length && filled.every(([e]) => e.isConnected)) return filled.every(([e, v]) => e.value === v) ? { ok: true } : { ok: false, mismatches: ['a field changed after Save'] };
        const want = (data.fields.find((f) => f.value && f.value.length > 2)?.value || '').replace(/\s+/g, ' ').slice(0, 40).toLowerCase();
        if (!want) return { ok: true };
        for (let i = 0; i < 6; i++) {
          if ((document.body.innerText || '').replace(/\s+/g, ' ').toLowerCase().includes(want)) return { ok: true };
          await sleep(1500);
        }
        return { ok: false, mismatches: [want] };
      },
    };
    const page = A.createPage(base);
    const h = {
      ...page,
      state: async () => { const r = await runMsg('state'); run = r?.run ?? run; return { step: r?.step || null }; },
      act: async (action, payload) => { const r = await runMsg(action, payload); run = r?.run ?? run; if (action === 'saved') filled = []; return r; },
    };
    let out;
    try { out = await A.runLoop(h); } catch (e) { out = { outcome: 'error', note: e.message }; }
    autoBusy = false;
    barNote = el('div', { class: out.outcome === 'finished' || out.outcome === 'manual' ? 'note' : 'note warn', role: 'status' },
      out.outcome === 'finished' ? 'Automatic run done. The app has the summary.'
      : out.outcome === 'manual' ? `Stopped at a step that needs you: ${run?.steps?.[run.index]?.modeReason || 'do it by hand.'}`
      : out.outcome === 'stopped' ? 'Stopped. The form is as it was.'
      : out.outcome === 'paused' ? 'Paused: see what to do below.' : `Could not go on: ${out.note || 'unknown error'}`);
    dataAt = 0;
    await drawBar();
  }

  function barFill() {
    if (run?.paused) return;
    const stop = I?.detect(pageNow(), step().site); // before each field
    if (stop) return void checkInterrupts();
    let res;
    try { res = F.fillForm(data.fields, data.finders, { id: step().entry }); } catch (e) { res = { ok: false, reason: `Could not fill: ${e.message}.` }; }
    barUndo = !!res.canUndo;
    filled = res.ok ? [...document.querySelectorAll('input:not([type=password]):not([type=hidden]), textarea')].filter((e) => e.value).map((e) => [e, e.value]) : [];
    runMsg('at', { field: step()?.entry ?? null });
    barNote = el('div', { class: res.ok ? (res.warn ? 'note warn' : 'note') : 'note bad', role: 'status' }, res.ok ? res.note
      : `${res.reason.startsWith('No profile') ? `Open the edit form for "${step().group}" first, then press Fill.` : res.reason}`);
    drawBar();
  }

  function barUndoFill() {
    const res = F.undoForm();
    barUndo = false;
    barNote = el('div', { class: res.ok ? 'note' : 'note bad', role: 'status' }, res.ok ? res.note : res.reason);
    drawBar();
  }

  async function barAct(action) {
    const res = await runMsg(action);
    barUndo = false;
    actedHere = action !== 'stop';
    barNote = res?.note ? el('div', { class: res.ok ? 'note' : 'note bad', role: 'status' }, res.note) : null;
    run = res?.run ?? null;
    dataAt = 0; // the changed list moved on
    if (action === 'saved' || action === 'skip') filled = [];
    await drawBar();
    checkInterrupts(); // after each save
  }

  document.documentElement.append(barHost);
  chrome.storage?.local?.get('run').then((r) => { run = r.run ?? null; drawBar(); }).catch(() => {});
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes.run) return;
    const next = changes.run.newValue ?? null;
    // Our own Saved/Skip already drew this state.
    if (next && run && next.index === run.index && next.finished === run.finished && next.startedAt === run.startedAt
      && JSON.stringify(next.paused) === JSON.stringify(run.paused)) return;
    run = next;
    barUndo = false;
    if (!run) actedHere = false;
    drawBar();
  });
})();

// Save this job (application tracker, ticket 4). A small button on a job page. It reads the title,
// company and ad text the page already shows, only when the user clicks it, and hands them to the
// background to save in the tracker. It never clicks, fills or submits anything on the site.
// OnlineJobs.ph bars automated means, so there nothing is read: the user pastes the ad into a panel.
(() => {
  if (globalThis.__resumechoSave || !globalThis.ResumechoJob) return;
  globalThis.__resumechoSave = true;
  const J = globalThis.ResumechoJob;
  let cfg = null;
  let shownFor = '';

  const host = document.createElement('resumecho-save');
  host.style.cssText = 'all:initial;position:fixed;left:0;bottom:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .save, .panel { pointer-events: auto; position: fixed; left: 16px; display: none; }
    .save { bottom: 16px; padding: 6px 12px; border-radius: 6px; border: 1px solid #4fae74; background: #0a1d12; color: #8cffb2;
      font-weight: 600; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.35), 0 0 6px rgba(140,255,178,.25); }
    .save:hover, .save:focus-visible { background: #12301f; outline: 2px solid #8cffb2; outline-offset: 1px; }
    .save:disabled { opacity: .7; cursor: default; }
    .panel { bottom: 56px; width: 320px; padding: 8px; background: #0a1d12; color: #d9f7e4; border: 1px solid #1f4a31; border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,.35); }
    .panel label { display: block; margin: 4px 0 2px; color: #86b898; font-size: 12px; }
    .panel input, .panel textarea { width: 100%; padding: 4px 6px; border: 1px solid #2f6b47; border-radius: 6px; background: #04110a; color: #d9f7e4; }
    .panel textarea { height: 110px; resize: vertical; }
    .row { display: flex; gap: 6px; margin-top: 8px; justify-content: flex-end; }
    .row button { border: 1px solid #2f6b47; background: #04110a; color: #d9f7e4; border-radius: 6px; padding: 2px 10px; cursor: pointer; }
    .row button.go { background: #8cffb2; border-color: #4fae74; color: #04110a; }
    .hint { margin-top: 6px; color: #86b898; font-size: 12px; }`;
  const mk = (tag, props = {}, text) => { const n = document.createElement(tag); Object.assign(n, props); if (text) n.textContent = text; return n; };
  const btn = mk('button', { type: 'button', className: 'save', title: 'Resumecho: save this job to your tracker' }, '＋ Save this job');
  const panel = mk('div', { className: 'panel', role: 'dialog' });
  panel.setAttribute('aria-label', 'Resumecho: save this job');
  root.append(style, btn, panel);

  const fields = {};
  const field = (key, label, tag) => {
    const input = mk(tag, { id: `rs-${key}` });
    if (tag === 'input') input.type = 'text';
    fields[key] = input;
    panel.append(mk('label', { htmlFor: `rs-${key}` }, label), input);
  };
  field('title', 'Job title', 'input');
  field('company', 'Company', 'input');
  field('adText', 'Paste the job ad (optional)', 'textarea');
  const hint = mk('div', { className: 'hint' }, 'This site asks that nothing be read automatically, so you paste the details in.');
  const cancel = mk('button', { type: 'button' }, 'Cancel');
  const go = mk('button', { type: 'button', className: 'go' }, 'Save');
  const row = mk('div', { className: 'row' });
  row.append(cancel, go); // (mk's third argument is text, so the buttons cannot go through it)
  panel.append(hint, row);
  for (const n of [btn, panel]) n.addEventListener('keydown', (e) => e.stopPropagation());

  function label(text, busy) { btn.textContent = text; btn.disabled = !!busy; }
  function reset() { label('＋ Save this job', false); panel.style.display = 'none'; for (const k in fields) fields[k].value = ''; }

  async function send(msg) {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'resumecho:save-job', ...msg });
      if (r?.ok) label(r.duplicate ? '✓ Already saved' : '✓ Saved', true);
      else label(r?.reason === 'empty' ? 'Nothing to save here' : 'Could not save', false);
    } catch {
      label('Reload the page', false); // the extension was reloaded under this tab
    }
    panel.style.display = 'none';
  }

  btn.addEventListener('click', () => {
    if (!cfg) return;
    if (cfg.job.paste) { panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; if (panel.style.display === 'block') fields.title.focus(); return; }
    const r = J.read(cfg.job, location.href, document);
    send({ title: r.title, company: r.company, adText: r.adText, link: r.link });
  });
  cancel.addEventListener('click', () => { panel.style.display = 'none'; });
  go.addEventListener('click', () => send({ title: fields.title.value, company: fields.company.value, adText: fields.adText.value }));

  // Job pages change without a reload on these sites, so look again now and then.
  function check() {
    const on = !!cfg && J.isJobPage(cfg.job, location.href, document);
    if (!on) { if (host.isConnected) host.remove(); shownFor = ''; return; }
    if (!host.isConnected) document.documentElement.append(host);
    btn.style.display = 'block';
    if (shownFor !== location.href) { reset(); shownFor = location.href; }
  }

  (async () => {
    try { cfg = await chrome.runtime.sendMessage({ type: 'resumecho:job-config' }); } catch { cfg = null; }
    if (!cfg?.ok) return;
    check();
    setInterval(check, 1500);
  })();
})();

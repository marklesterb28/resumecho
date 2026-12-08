// The in-page fill engine, shared by the toolbar popup and the inline Fill button.
//
// Written as a plain script (no import/export) so the same file can be:
//   - injected by the popup with chrome.scripting.executeScript({ files: [...] }),
//   - loaded as a content script before inline.js on the sites you turned on,
//   - imported for its side effect by lib/fill.js (the module the app and tests use).
// It defines one global, ResumechoFill, and touches nothing else.
//
// fillInPage(value, labelPatterns, { target }) order of targets:
//   0. the element passed as `target` (the inline button knows which field it sits on)
//   1. the field the user clicked into (focused), if its label fits this field type
//   2. a visible field whose label fits, inside an open dialog first, then the page
//   3. the focused field even if its label is unknown (sites with unlabelled inputs)
// If none is found it fills nothing and says so ("this page changed" -> copy mode).
// After filling it lets go of the field (blur) and checks the text landed.
// It never clicks Save.

globalThis.ResumechoFill = (() => {
  const isEditable = (el) => !!el && el.nodeType === 1 && !el.disabled && !el.readOnly && (
    el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && /^(text|search|url|email|tel|)$/i.test(el.type || '')) ||
    el.isContentEditable);
  const visible = (el) => el.getClientRects().length > 0;
  const deepActive = (doc) => {
    let a = doc.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  // A contenteditable's editable root (the element with the attribute), not an inner paragraph.
  const editableRoot = (el) => {
    if (!el || !el.isContentEditable) return el;
    let r = el;
    while (r.parentElement && r.parentElement.isContentEditable) r = r.parentElement;
    return r;
  };

  // Every name a field goes by, best first. Each part is tested on its own so
  // anchored patterns like /^about/ work.
  const labelsOf = (el) => {
    const parts = [];
    if (el.labels) for (const l of el.labels) parts.push(l.innerText);
    parts.push(el.getAttribute('aria-label'));
    const by = el.getAttribute('aria-labelledby');
    if (by) for (const id of by.split(/\s+/)) parts.push(document.getElementById(id)?.innerText);
    parts.push(el.getAttribute('placeholder'));
    // nearest label-like text in the same form group
    const group = el.parentElement?.closest('div, fieldset, li, section');
    const heading = group?.querySelector('label, legend, h2, h3, span');
    if (heading && heading !== el && !heading.contains(el)) parts.push(heading.innerText);
    parts.push(el.name, el.id);
    return parts.map((s) => (s || '').trim()).filter(Boolean);
  };

  // The site's own search box ("Search for a job title") is never a profile field.
  // Upwork's Company and Title boxes are type="search" typeaheads inside its edit dialog: there a
  // search-type box with a label of its own is a form field, not the site's search bar.
  const ownLabels = (el) => [...(el.labels || [])].map((l) => l.innerText).concat(el.getAttribute('aria-label'),
    ...(el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText));
  const inEditDialog = (el) => !!el.closest('[role="dialog"], dialog[open], [aria-modal="true"]') &&
    ownLabels(el).some((part) => part && part.trim() && !/^search\b/i.test(part.trim()));
  const isSearchBox = (el) => (el.type === 'search' && !inEditDialog(el)) || !!el.closest('[role="search"], form[action*="search" i]') ||
    labelsOf(el).some((part) => /^search\b/i.test(part));

  const typesOf = (labels, finders) => Object.entries(finders || {})
    .filter(([, patterns]) => patterns.some((s) => { const r = new RegExp(s, 'i'); return labels.some((part) => r.test(part)); }))
    .map(([type]) => type);

  /** Which field types (keys of FIELD_FINDERS) an element's labels fit, in the order given. */
  function fieldTypes(el, finders) {
    if (!isEditable(el) || isSearchBox(el)) return [];
    return typesOf(labelsOf(el), finders);
  }

  // ---- Non-text controls: native select, checkbox / switch, radio group, month + year pair ----
  // A control is { kind: 'select' | 'checkbox' | 'radio' | 'date', el, labels, ... }. Found by label
  // text or aria-label only, never by id or class. These are never touched, whatever the profile says:
  // "Notify network" (it messages the user's network) and "End current position as of now".
  const NEVER = /notify (your )?network|end current position/i;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const firstOpt = (sel) => norm(sel.options[0]?.text);
  const isOn = (el) => (el.tagName === 'INPUT' ? el.checked : el.getAttribute('aria-checked') === 'true');
  const wantsOn = (v) => /^(true|yes|on|1|checked)$/i.test(String(v).trim());
  const radioLabel = (r) => (r.labels?.[0]?.innerText || r.getAttribute('aria-label') || r.closest('label')?.innerText || '').trim();
  const fire = (el, ...types) => types.forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

  // Label of a group of controls: its legend, aria-label, or the first child text that holds no control.
  function groupLabels(root) {
    const parts = [root.querySelector(':scope > legend')?.innerText, root.getAttribute('aria-label')];
    for (const id of (root.getAttribute('aria-labelledby') || '').split(/\s+/)) if (id) parts.push(document.getElementById(id)?.innerText);
    if (!parts.some(Boolean)) {
      for (const ch of root.children) if (!ch.querySelector('select, input') && norm(ch.innerText)) { parts.push(ch.innerText); break; }
    }
    return parts.map((s) => (s || '').trim()).filter(Boolean);
  }

  // Month + Year selects under one ancestor, told apart by their placeholder options.
  function datePairs(scope) {
    const out = [];
    const used = new Set();
    for (const m of scope.querySelectorAll('select')) {
      if (firstOpt(m) !== 'month' || used.has(m) || m.disabled || !visible(m)) continue;
      for (let root = m.parentElement; root && root !== scope.parentElement; root = root.parentElement) {
        const sels = [...root.querySelectorAll('select')];
        if (sels.filter((s) => firstOpt(s) === 'month').length > 1) break;
        const y = sels.find((s) => firstOpt(s) === 'year');
        if (y) { out.push({ kind: 'date', el: root, month: m, year: y, labels: groupLabels(root) }); used.add(m); used.add(y); break; }
      }
    }
    return out;
  }

  function radioGroups(scope) {
    const groups = new Map();
    for (const r of scope.querySelectorAll('input[type="radio"]')) {
      if (r.disabled || !(visible(r) || [...(r.labels || [])].some(visible))) continue;
      const box = r.closest('fieldset, [role="radiogroup"]') || r.parentElement;
      if (!groups.has(box)) groups.set(box, []);
      groups.get(box).push(r);
    }
    return [...groups].map(([box, radios]) => ({ kind: 'radio', el: box, radios, labels: groupLabels(box) }));
  }

  /** Every non-text control of a form that Resumecho may fill, with the names it goes by. */
  function controlsIn(scope) {
    const out = datePairs(scope);
    const inPair = new Set(out.flatMap((p) => [p.month, p.year]));
    for (const s of scope.querySelectorAll('select')) {
      if (!inPair.has(s) && !s.disabled && visible(s)) out.push({ kind: 'select', el: s, labels: labelsOf(s) });
    }
    for (const c of scope.querySelectorAll('input[type="checkbox"], [role="switch"]')) {
      if (!c.disabled && visible(c)) out.push({ kind: 'checkbox', el: c, labels: labelsOf(c) });
    }
    out.push(...radioGroups(scope));
    return out.filter((c) => !c.labels.some((l) => NEVER.test(l)));
  }

  // Index of the option whose text or value equals one of `wants` (placeholder options never match).
  const pick = (sel, wants) => {
    const w = wants.map(norm);
    return [...sel.options].findIndex((o) => o.value !== '' && (w.includes(norm(o.text)) || w.includes(norm(o.value))));
  };
  const setSelect = (sel, i) => { sel.selectedIndex = i; fire(sel, 'input', 'change'); };
  const noMatch = (v, names) => ({ ok: false, reason: `no option matches '${v}'. Options: ${names.join(', ')}` });
  const optionNames = (sel) => [...sel.options].filter((o) => o.value !== '').map((o) => o.text.trim());
  const parseDate = (v) => { const m = /^\s*(\d{4})(?:-(\d{1,2}))?/.exec(String(v)); return m ? { y: m[1], m: m[2] ? Number(m[2]) : null } : null; };
  const monthWants = (n) => [MONTHS[n - 1], String(n), String(n).padStart(2, '0')];
  const DONE = 'Filled. Review it on the page, then press Save yourself.';

  /** The control's state before a fill, so undoForm can put it back. */
  function snapshot(c) {
    if (c.kind === 'select') return c.el.selectedIndex;
    if (c.kind === 'checkbox') return isOn(c.el);
    if (c.kind === 'radio') return c.radios.findIndex((r) => r.checked);
    return { m: c.month.selectedIndex, y: c.year.selectedIndex };
  }

  function restore(c, s) {
    if (c.kind === 'select') setSelect(c.el, s);
    else if (c.kind === 'checkbox') { if (isOn(c.el) !== s) c.el.click(); }
    else if (c.kind === 'radio') {
      if (s >= 0) { if (!c.radios[s].checked) c.radios[s].click(); }
      else for (const r of c.radios) if (r.checked) { r.checked = false; fire(r, 'change'); }
    } else { setSelect(c.month, s.m); setSelect(c.year, s.y); }
  }

  /** Does the control already hold this value? */
  function sameControl(c, value) {
    if (c.kind === 'select') { const i = pick(c.el, [String(value)]); return i >= 0 && i === c.el.selectedIndex; }
    if (c.kind === 'checkbox') return isOn(c.el) === wantsOn(value);
    if (c.kind === 'radio') return norm(radioLabel(c.radios.find((r) => r.checked) || { labels: [], getAttribute: () => '', closest: () => null })) === norm(value);
    const d = parseDate(value);
    if (!d) return false;
    const yi = pick(c.year, [d.y]);
    const mi = d.m ? pick(c.month, monthWants(d.m)) : -1;
    return yi >= 0 && yi === c.year.selectedIndex && (d.m ? mi >= 0 && mi === c.month.selectedIndex : true);
  }

  /** Set one control to `value`. Same result shape as fillInPage; unknown options are reported, never guessed. */
  function fillControl(c, value) {
    const v = String(value);
    if (c.kind === 'select') {
      const i = pick(c.el, [v]);
      if (i < 0) return noMatch(v, optionNames(c.el));
      setSelect(c.el, i);
      return { ok: true, readBackOk: c.el.selectedIndex === i, note: `Selected "${c.el.options[i].text.trim()}". Review it on the page, then press Save yourself.` };
    }
    if (c.kind === 'checkbox') {
      const want = wantsOn(v);
      const sw = c.el.tagName !== 'INPUT' || c.el.getAttribute('role') === 'switch';
      if (isOn(c.el) !== want) c.el.click();
      const now = isOn(c.el);
      const word = sw ? (now ? 'on' : 'off') : (now ? 'ticked' : 'unticked');
      return { ok: true, readBackOk: now === want, note: now === want ? `${sw ? 'Switched' : 'Now'} ${word}. Review it on the page.` : `Tried, but it is still ${word}. Set it yourself.` };
    }
    if (c.kind === 'radio') {
      const r = c.radios.find((x) => norm(radioLabel(x)) === norm(v));
      if (!r) return noMatch(v, c.radios.map(radioLabel));
      if (!r.checked) r.click();
      return { ok: true, readBackOk: r.checked, note: `Chose "${radioLabel(r)}". Review it on the page, then press Save yourself.` };
    }
    const d = parseDate(v);
    if (!d) return { ok: false, reason: `cannot read '${v}' as a date (want YYYY-MM or YYYY)` };
    const yi = pick(c.year, [d.y]);
    if (yi < 0) return noMatch(d.y, optionNames(c.year));
    const mi = d.m ? pick(c.month, monthWants(d.m)) : -1;
    if (d.m && mi < 0) return noMatch(MONTHS[d.m - 1] || d.m, optionNames(c.month));
    if (mi >= 0) setSelect(c.month, mi);
    setSelect(c.year, yi);
    if (!d.m) return { ok: true, readBackOk: false, note: 'Year filled, no month known: pick the month yourself.' };
    return { ok: true, readBackOk: c.year.selectedIndex === yi && c.month.selectedIndex === mi, note: DONE };
  }

  // ---- Typeahead boxes (LinkedIn: title, organization, school, degree, skill, language ...) ----
  // Typing is not enough: the site only links the entry once a suggestion is clicked. The
  // suggestions are [role=option] inside a [role=listbox], about 2 s after typing. We pick the one
  // that matches the value (exact, then starts-with, then contains), never a loosely related one,
  // never a "create new" option, never anything outside the listbox.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Fields measured to keep typed text that matches no suggestion (linkedin-fields.md §13).
  // Skill needs a pick; school, field of study, location and language are not measured: pick required.
  const FREE_TEXT = new Set(['title', 'company', 'degree', 'credentialName', 'issuer']);
  const CREATE_NEW = /^\s*(create|add)\b|\bcreate (a )?new\b|\badd (a )?new\b/i;
  const optionText = (o) => norm(o.innerText || o.textContent);
  const optionNameOf = (o) => norm((o.innerText || o.textContent || '').split('\n').map((s) => s.trim()).find(Boolean));
  const openOptions = () => [...document.querySelectorAll('[role="listbox"] [role="option"]')].filter(visible);

  function bestOption(options, value) {
    const want = norm(value);
    const ok = options.filter((o) => !CREATE_NEW.test(o.innerText || o.textContent || ''));
    const names = (o) => [optionNameOf(o), optionText(o)];
    for (const test of [(n) => n === want, (n) => n.startsWith(want), (n) => n.includes(want)]) {
      const hit = ok.find((o) => names(o).some(test));
      if (hit) return hit;
    }
    return null;
  }

  /**
   * Type `value` into a typeahead box and click the matching suggestion.
   * opts: freeText (a no-match keeps the typed text and is only a note), timeoutMs (default 5000),
   * pauseMs [min, max] human-pace pause before the click (default 200-500).
   * Result: { ok, readBackOk, note } or { ok: false, needsUser: true, reason } (typed text is left).
   */
  async function fillTypeahead(el, value, opts = {}) {
    const v = String(value);
    const timeout = opts.timeoutMs ?? 5000;
    const [lo, hi] = opts.pauseMs || [200, 500];
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    fire(el, 'input');
    const t0 = Date.now();
    let options = [];
    while (Date.now() - t0 < timeout) {
      options = openOptions();
      if (options.length) break;
      await sleep(100);
    }
    const settle = () => { if (opts.freeText) { fire(el, 'change'); el.blur(); } };
    if (!options.length) {
      settle();
      const why = `suggestions did not load, so '${v}' is only typed in`;
      return opts.freeText
        ? { ok: true, readBackOk: true, note: `Note: ${why}. This field accepts free text.` }
        : { ok: false, needsUser: true, reason: `${why}: pick one by hand` };
    }
    const hit = bestOption(options, v);
    if (!hit) {
      settle();
      return opts.freeText
        ? { ok: true, readBackOk: true, note: `Note: no suggestion matched '${v}'; kept the typed text (this field accepts free text).` }
        : { ok: false, needsUser: true, reason: `no suggestion matched '${v}', pick one by hand` };
    }
    await sleep(lo + Math.random() * (hi - lo));
    const chosen = (hit.innerText || hit.textContent || '').split('\n').map((s) => s.trim()).find(Boolean) || '';
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) hit.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
    hit.click();
    // The box should now show the chosen text; give the page a moment to write it.
    let shown = false;
    for (let i = 0; i < 10 && !shown; i++) {
      shown = norm(el.value) === norm(chosen) || norm(el.value) === optionText(hit);
      if (!shown) await sleep(50);
    }
    return { ok: true, readBackOk: shown, note: shown ? `Picked "${chosen}". Review it on the page, then press Save yourself.` : `Clicked "${chosen}", but the box shows "${el.value}". Check it.` };
  }

  function fillInPage(value, labelPatterns, opts = {}) {
    const regs = (labelPatterns || []).map((s) => new RegExp(s, 'i'));
    const matches = (el) => labelsOf(el).find((part) => regs.some((r) => r.test(part)));

    let target = null;
    let how = '';
    if (opts.target && isEditable(opts.target)) { target = editableRoot(opts.target); how = 'the field next to the Resumecho button'; }

    const active = deepActive(document);
    const focused = isEditable(active) && active !== document.body ? editableRoot(active) : null;
    // 1. focused field whose label fits; 2. any labelled match; 3. focused field with an unknown label
    if (!target && focused && matches(focused)) { target = focused; how = `focused field "${matches(focused).slice(0, 60)}"`; }

    if (!target && regs.length) {
      const scopes = [...document.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"]')].filter(visible);
      scopes.push(document);
      outer: for (const scope of scopes) {
        for (const el of scope.querySelectorAll('textarea, input, [contenteditable="true"], [contenteditable=""]')) {
          if (!isEditable(el) || !visible(el) || isSearchBox(el)) continue;
          const label = matches(el);
          if (label) { target = el; how = `field labelled "${label.slice(0, 60)}"`; break outer; }
        }
      }
    }
    if (!target && focused) { target = focused; how = 'the field you clicked into'; }
    if (!target) {
      return { ok: false, reason: 'No matching field found. Click into the field on the page, then press Fill again. If it keeps failing, the page may have changed: use Copy instead.' };
    }

    target.focus();
    if (target.isContentEditable) {
      // Rich-text editors (LinkedIn and Indeed use ProseMirror) turn every "\n" in one
      // insertText into its own paragraph, so blank lines double up. Insert paragraph by
      // paragraph instead: a blank line starts a new paragraph, a single newline is a line break.
      // ProseMirror / Tiptap editors (LinkedIn's Highlights) may have no line break inside a
      // paragraph at all: they drop it and run the lines together, and keep each line, bullets
      // included, as its own paragraph. There a single newline starts a new paragraph too.
      const lineBreak = target.closest('.ProseMirror') ? 'insertParagraph' : 'insertLineBreak';
      document.execCommand('selectAll', false);
      document.execCommand('delete', false);
      // List editors (Indeed's Description): after clearing, the caret sits in an empty bullet.
      // There every line becomes its own bullet (a new paragraph inside a list item is the next
      // item), and our own "• " marks are dropped so they do not appear twice.
      const sel = getSelection();
      const inList = sel.rangeCount && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('li');
      if (inList && target.contains(inList)) {
        String(value).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^\s*(?:[•\-*]|\d+[.)])\s+/, '').trim()).filter(Boolean)
          .forEach((line, i) => {
            if (i) document.execCommand('insertParagraph', false);
            document.execCommand('insertText', false, line);
          });
      } else String(value).replace(/\r\n?/g, '\n').split(/\n{2,}/).forEach((para, i) => {
        if (i) document.execCommand('insertParagraph', false);
        para.split('\n').forEach((line, j) => {
          if (j) document.execCommand(lineBreak, false);
          if (line) document.execCommand('insertText', false, line);
        });
      });
    } else {
      const proto = target.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(target, value);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Let go of the field so the next Fill does not land here by accident.
    target.blur();

    // Bullet marks may become real list bullets, so they do not count when reading back.
    const squash = (s) => String(s || '').replace(/(^|\n)\s*[•\-*]\s+/g, '$1').replace(/\s+/g, ' ').trim();
    const now = target.isContentEditable ? target.innerText : target.value;
    const readBackOk = squash(now) === squash(value);
    // A script can put more text in a field than its maxlength allows; the site would then reject or cut it.
    const maxLength = target.maxLength > 0 ? target.maxLength : null;
    const tooLong = maxLength !== null && String(value).length > maxLength;
    let note = 'Filled. Review it on the page, then press Save yourself.';
    if (!readBackOk) note = `Filled, but the field now holds ${squash(now).length} of ${squash(value).length} characters. Check it before saving.`;
    if (tooLong) note = `Filled, but this field allows ${maxLength} characters and the text has ${String(value).length}. Shorten it before saving.`;
    return { ok: true, how, readBackOk: readBackOk && !tooLong, maxLength, note };
  }

  // ---- Fill whole form ----
  // One click fills every field of the open form that Resumecho recognises. Which profile entry
  // the form is for (the intro, or one of several roles) is worked out from the form itself:
  // the entry whose field types fit the most fields wins, and a field that already holds that
  // entry's text (the company name of the role being edited) counts far more. When two entries
  // fit equally well, nothing is filled until the user picks one.

  const squash = (s) => String(s || '').replace(/(^|\n)\s*[•\-*]\s+/g, '$1').replace(/\s+/g, ' ').trim();
  const textOf = (el) => ((el.isContentEditable ? el.innerText : el.value) ?? '');
  let busy = false; // true while fillForm moves focus from field to field
  // Rich-text editors (Tiptap) focus themselves again a moment after we let go: stay "busy"
  // a little longer so that late focus does not move the inline menu away.
  let quietUntil = 0;
  // [{ el, before }] of the last fillForm, for undoForm. Kept on the page global because the popup
  // injects this file again before each call, which makes a fresh ResumechoFill.
  const lastForm = () => globalThis.__resumechoLastForm || [];

  // The form around the field the user is in; else the topmost open dialog; else the page.
  function formScope(anchor) {
    const a = anchor && anchor.nodeType === 1 && anchor !== document.body ? anchor : null;
    const near = a?.closest('form, dialog[open], [role="dialog"], [aria-modal="true"]');
    if (near) return near;
    const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]')].filter(visible);
    return dialogs[dialogs.length - 1] || document;
  }

  function formFields(scope) {
    const out = [];
    for (const el of scope.querySelectorAll('textarea, input, [contenteditable="true"], [contenteditable=""]')) {
      if (!isEditable(el) || !visible(el) || isSearchBox(el)) continue;
      const r = editableRoot(el);
      if (!out.includes(r)) out.push(r);
    }
    return out;
  }

  // fields: the site's rendered fields [{ key, group, label, value, fill }]; keys of one entry
  // share a prefix ("work:acme:2021-01:title"), page-wide fields have plain keys ("headline").
  function plan(fields, finders, anchor) {
    const scope = formScope(anchor || deepActive(document));
    const typed = [
      ...formFields(scope).map((el) => ({ el, types: fieldTypes(el, finders) })),
      ...controlsIn(scope).map((ctl) => ({ el: ctl.el, ctl, types: typesOf(ctl.labels, finders) })),
    ].filter((x) => x.types.length);
    const entries = new Map();
    for (const f of fields || []) {
      if (!f.fill || f.value == null || !squash(String(f.value))) continue;
      const id = f.key.includes(':') ? f.key.slice(0, f.key.lastIndexOf(':')) : '';
      if (!entries.has(id)) entries.set(id, { id, group: f.group, byType: {} });
      const e = entries.get(id);
      if (!e.byType[f.fill]) e.byType[f.fill] = f;
    }
    const cands = [];
    for (const e of entries.values()) {
      const used = new Set();
      const assign = [];
      let score = 0;
      for (const { el, ctl, types } of typed) {
        const t = types.find((x) => e.byType[x] && !used.has(x));
        if (!t) continue;
        used.add(t);
        const f = e.byType[t];
        const same = ctl ? sameControl(ctl, f.value) : squash(textOf(el)) === squash(f.value);
        score += same ? 11 : 1;
        assign.push({ el, ctl, f, same, page: pageLabel(el, ctl) });
      }
      if (!assign.length) continue;
      if (e.id && used.has('company')) score += 0.5; // a company field means a role's form
      const label = e.id ? e.group : [...new Set(assign.map((a) => a.f.group))].join(' + ');
      cands.push({ id: e.id, label, score, assign });
    }
    cands.sort((a, b) => b.score - a.score);
    return { cands, ambiguous: cands.length > 1 && cands[0].score === cands[1].score };
  }

  const pageLabel = (el, ctl) => ((ctl ? ctl.labels[0] : labelsOf(el)[0]) || 'field').slice(0, 40);

  /** What Fill whole form would do here, as plain data (safe to return from executeScript). */
  function describeForm(fields, finders, opts = {}) {
    const { cands, ambiguous } = plan(fields, finders, opts.anchor);
    return {
      ok: cands.length > 0,
      ambiguous,
      candidates: cands.map((c) => ({
        id: c.id, label: c.label,
        toFill: c.assign.filter((a) => !a.same).length,
        fields: c.assign.map((a) => ({ page: a.page, label: a.f.label, same: a.same })),
      })),
      reason: cands.length ? '' : 'No profile fields recognised on this page. Open the edit form, click into one of its fields, and try again.',
    };
  }

  // Shared by fillForm and fillFormAsync. With defer, typeahead boxes are not touched here: they
  // come back in `pending` for fillFormAsync, which needs to wait for the site's suggestions.
  function runForm(fields, finders, opts, defer) {
    const { cands, ambiguous } = plan(fields, finders, opts.anchor);
    let c = null;
    if ('id' in opts && opts.id != null) c = cands.find((x) => x.id === opts.id);
    else if (!ambiguous) c = cands[0];
    // The guide is on a page-wide step (Intro, About) but the open form fits a role or other entry
    // better (LinkedIn's role form has a Location box too): fill nothing rather than the wrong entry.
    if (c && c.id === '' && 'id' in opts && cands.some((x) => x.id && x.score > c.score)) {
      return { fail: { ok: false, reason: 'The form that is open looks like a different entry from this step. Close it, or use Skip, then open the form for this step.' } };
    }
    if (!c) {
      return { fail: { ok: false, reason: cands.length
        ? 'More than one entry of your profile fits this form. Pick which one it is for.'
        : 'No profile fields recognised on this page. Open the edit form, click into one of its fields, and try again.' } };
    }
    const done = [];
    const undo = [];
    const pending = [];
    let unchanged = 0;
    busy = true;
    try {
      const apply = (a) => {
        if (a.same) { unchanged++; return; }
        const before = a.ctl ? snapshot(a.ctl) : textOf(a.el);
        if (defer && a.f.control === 'typeahead' && !a.ctl) { undo.push({ el: a.el, before }); pending.push(a); return; }
        const res = a.ctl ? fillControl(a.ctl, a.f.value) : fillInPage(a.f.value, [], { target: a.el });
        if (res.ok) undo.push({ el: a.el, ctl: a.ctl, before });
        done.push({ page: a.page, label: a.f.label, ok: res.ok, readBackOk: !!res.readBackOk, note: res.ok ? res.note : res.reason });
      };
      // Checkboxes first: "I currently work here" shows or hides the end date, so look again after.
      const boxes = c.assign.filter((a) => a.ctl?.kind === 'checkbox');
      boxes.forEach(apply);
      if (boxes.some((a) => !a.same)) {
        const again = plan(fields, finders, opts.anchor).cands.find((x) => x.id === c.id);
        if (again) c = again;
      }
      c.assign.filter((a) => a.ctl?.kind !== 'checkbox').forEach(apply);
    } finally { busy = false; quietUntil = Date.now() + 600; }
    globalThis.__resumechoLastForm = undo;
    return { c, done, undo, pending, unchanged };
  }

  function summarize({ c, done, undo, unchanged }) {
    const filled = done.filter((d) => d.ok).length;
    const warn = done.filter((d) => !d.ok || !d.readBackOk);
    let note = `Filled ${filled} field${filled === 1 ? '' : 's'} for ${c.label}.`;
    if (unchanged) note += ` ${unchanged} already matched.`;
    note += warn.length ? ` Check: ${warn.map((d) => `${d.page} (${d.note})`).join(' ')}` : ' Review them, then press Save on the page yourself.';
    return { ok: filled > 0 || unchanged > 0, label: c.label, filled, unchanged, fields: done, warn: warn.length, canUndo: undo.length > 0, note };
  }

  /** Fill every recognised field of the form for one entry (opts.id), or the clear best fit. Typeahead boxes are only typed into: use fillFormAsync to pick suggestions. */
  function fillForm(fields, finders, opts = {}) {
    const r = runForm(fields, finders, opts, false);
    return r.fail || summarize(r);
  }

  /** Like fillForm, but typeahead boxes also get a suggestion picked (see fillTypeahead). */
  async function fillFormAsync(fields, finders, opts = {}) {
    const r = runForm(fields, finders, opts, true);
    if (r.fail) return r.fail;
    busy = true;
    try {
      for (const a of r.pending) {
        const res = await fillTypeahead(a.el, a.f.value, { freeText: a.f.freeText ?? FREE_TEXT.has(a.f.fill), ...opts.typeahead });
        r.done.push({ page: a.page, label: a.f.label, ok: res.ok, readBackOk: !!res.readBackOk, needsUser: !!res.needsUser, note: res.ok ? res.note : res.reason });
      }
    } finally { busy = false; quietUntil = Date.now() + 600; }
    return summarize(r);
  }

  /** Put back what the fields of the last fillForm held before it. */
  function undoForm() {
    const items = lastForm().filter((u) => u.el.isConnected);
    globalThis.__resumechoLastForm = [];
    if (!items.length) return { ok: false, reason: 'Nothing to undo here (the form was closed or already undone). Use Cancel on the site.' };
    busy = true;
    let ok = 0;
    try {
      // Last filled, first undone: the end date goes back before "currently work here" hides it again.
      for (const u of items.reverse()) {
        if (u.ctl) { restore(u.ctl, u.before); ok++; } else if (fillInPage(u.before.replace(/\n$/, ''), [], { target: u.el }).ok) ok++;
      }
    } finally { busy = false; quietUntil = Date.now() + 600; }
    return { ok: ok > 0, note: `Undone: ${ok} field${ok === 1 ? ' has its' : 's have their'} earlier value back. Nothing was saved.` };
  }

  return {
    fillInPage, fieldTypes, isEditable, isSearchBox, labelsOf, editableRoot, controlsIn, fillControl, fillTypeahead,
    describeForm, fillForm, fillFormAsync, undoForm, isBusy: () => busy || Date.now() < quietUntil,
  };
})();

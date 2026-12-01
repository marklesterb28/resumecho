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

  /** Which field types (keys of FIELD_FINDERS) an element's labels fit, in the order given. */
  function fieldTypes(el, finders) {
    if (!isEditable(el) || isSearchBox(el)) return [];
    const labels = labelsOf(el);
    return Object.entries(finders || {})
      .filter(([, patterns]) => patterns.some((s) => { const r = new RegExp(s, 'i'); return labels.some((part) => r.test(part)); }))
      .map(([type]) => type);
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
    const typed = formFields(formScope(anchor || deepActive(document)))
      .map((el) => ({ el, types: fieldTypes(el, finders) })).filter((x) => x.types.length);
    const entries = new Map();
    for (const f of fields || []) {
      if (!f.fill || !squash(f.value)) continue;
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
      for (const { el, types } of typed) {
        const t = types.find((x) => e.byType[x] && !used.has(x));
        if (!t) continue;
        used.add(t);
        const f = e.byType[t];
        const same = squash(textOf(el)) === squash(f.value);
        score += same ? 11 : 1;
        assign.push({ el, f, same });
      }
      if (!assign.length) continue;
      if (e.id && used.has('company')) score += 0.5; // a company field means a role's form
      const label = e.id ? e.group : [...new Set(assign.map((a) => a.f.group))].join(' + ');
      cands.push({ id: e.id, label, score, assign });
    }
    cands.sort((a, b) => b.score - a.score);
    return { cands, ambiguous: cands.length > 1 && cands[0].score === cands[1].score };
  }

  const pageLabel = (el) => (labelsOf(el)[0] || 'field').slice(0, 40);

  /** What Fill whole form would do here, as plain data (safe to return from executeScript). */
  function describeForm(fields, finders, opts = {}) {
    const { cands, ambiguous } = plan(fields, finders, opts.anchor);
    return {
      ok: cands.length > 0,
      ambiguous,
      candidates: cands.map((c) => ({
        id: c.id, label: c.label,
        toFill: c.assign.filter((a) => !a.same).length,
        fields: c.assign.map((a) => ({ page: pageLabel(a.el), label: a.f.label, same: a.same })),
      })),
      reason: cands.length ? '' : 'No profile fields recognised on this page. Open the edit form, click into one of its fields, and try again.',
    };
  }

  /** Fill every recognised field of the form for one entry (opts.id), or the clear best fit. */
  function fillForm(fields, finders, opts = {}) {
    const { cands, ambiguous } = plan(fields, finders, opts.anchor);
    let c = null;
    if ('id' in opts && opts.id != null) c = cands.find((x) => x.id === opts.id);
    else if (!ambiguous) c = cands[0];
    // The guide is on a page-wide step (Intro, About) but the open form fits a role or other entry
    // better (LinkedIn's role form has a Location box too): fill nothing rather than the wrong entry.
    if (c && c.id === '' && 'id' in opts && cands.some((x) => x.id && x.score > c.score)) {
      return { ok: false, reason: 'The form that is open looks like a different entry from this step. Close it, or use Skip, then open the form for this step.' };
    }
    if (!c) {
      return { ok: false, reason: cands.length
        ? 'More than one entry of your profile fits this form. Pick which one it is for.'
        : 'No profile fields recognised on this page. Open the edit form, click into one of its fields, and try again.' };
    }
    const done = [];
    const undo = [];
    let unchanged = 0;
    busy = true;
    try {
      for (const a of c.assign) {
        if (a.same) { unchanged++; continue; }
        const before = textOf(a.el);
        const res = fillInPage(a.f.value, [], { target: a.el });
        if (res.ok) undo.push({ el: a.el, before });
        done.push({ page: pageLabel(a.el), label: a.f.label, ok: res.ok, readBackOk: !!res.readBackOk, note: res.ok ? res.note : res.reason });
      }
    } finally { busy = false; quietUntil = Date.now() + 600; }
    globalThis.__resumechoLastForm = undo;
    const filled = done.filter((d) => d.ok).length;
    const warn = done.filter((d) => !d.ok || !d.readBackOk);
    let note = `Filled ${filled} field${filled === 1 ? '' : 's'} for ${c.label}.`;
    if (unchanged) note += ` ${unchanged} already matched.`;
    note += warn.length ? ` Check: ${warn.map((d) => `${d.page} (${d.note})`).join(' ')}` : ' Review them, then press Save on the page yourself.';
    return { ok: filled > 0 || unchanged > 0, label: c.label, filled, unchanged, fields: done, warn: warn.length, canUndo: undo.length > 0, note };
  }

  /** Put back what the fields of the last fillForm held before it. */
  function undoForm() {
    const items = lastForm().filter((u) => u.el.isConnected);
    globalThis.__resumechoLastForm = [];
    if (!items.length) return { ok: false, reason: 'Nothing to undo here (the form was closed or already undone). Use Cancel on the site.' };
    busy = true;
    let ok = 0;
    try {
      for (const u of items) if (fillInPage(u.before.replace(/\n$/, ''), [], { target: u.el }).ok) ok++;
    } finally { busy = false; quietUntil = Date.now() + 600; }
    return { ok: ok > 0, note: `Undone: ${ok} field${ok === 1 ? ' has its' : 's have their'} earlier text back. Nothing was saved.` };
  }

  return {
    fillInPage, fieldTypes, isEditable, isSearchBox, labelsOf, editableRoot,
    describeForm, fillForm, undoForm, isBusy: () => busy || Date.now() < quietUntil,
  };
})();

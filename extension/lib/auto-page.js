// Automatic run (level A), page side. A classic script: sets globalThis.ResumechoAuto.
//
//   allowedPress(text)  the only buttons the run may press: "Save" and, on a share prompt, "Skip".
//   runStep / runLoop   the step and run logic over an adapter (pure, no DOM; tested with a fake).
//   createPage(env)     the real adapter over a document: fill, press Save, read the site's answer,
//                       leave the share prompt with Skip, read back.
//
// Every click in the automatic run goes through `press()` below, which re-checks the button's
// own label against allowedPress. Apply, Submit application, Send, Connect, Post now, Next and
// Notify network can never be pressed, whatever the caller asks.
(() => {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  /** 'save' | 'skip' | null. An exact label match, so "Save and apply" or "Save as draft" are refused. */
  function allowedPress(text) {
    const t = norm(text);
    return t === 'save' ? 'save' : t === 'skip' ? 'skip' : null;
  }

  // ---- one step ----
  // adapter = { stopped(), interrupt(), pace(), fill(step), save(step), readBack(step) }
  // outcome: saved | dropped (reason) | stopped | paused (interrupt)

  async function runStep(a, step) {
    const guard = () => {
      if (a.stopped()) return { outcome: 'stopped' };
      const interrupt = a.interrupt();
      return interrupt ? { outcome: 'paused', interrupt } : null;
    };
    let g = guard(); if (g) return g;
    await a.pace();
    g = guard(); if (g) return g;
    const filled = await a.fill(step);
    if (!filled.ok) return { outcome: 'dropped', reason: filled.reason || 'The form could not be filled' };
    let retried = false, diff = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      g = guard(); if (g) return g;
      await a.pace();
      g = guard(); if (g) return g;
      const saved = await a.save(step);
      if (!saved.ok) {
        // A retry after a failed read-back may find the form already closed: the mismatch is the real reason.
        if (attempt === 1) return { outcome: 'dropped', reason: diff || saved.reason || 'The site did not accept the save' };
        retried = true;
        continue;
      }
      g = guard(); if (g) return g;
      const back = await a.readBack(step);
      if (back.ok) return { outcome: 'saved', retried };
      diff = 'Read-back differs: ' + (back.mismatches || []).join(', ');
      if (attempt === 1) return { outcome: 'dropped', reason: diff };
      retried = true;
    }
  }

  // ---- the run ----
  // h = adapter + { state() -> { step }, act(action, payload) }. Goes on while steps are automatic.

  async function runLoop(h) {
    for (;;) {
      const { step } = await h.state();
      if (!step) return { outcome: 'finished' };
      if (step.mode !== 'auto') return { outcome: 'manual' };
      if (step.removed || !step.fillable) {
        await h.act('drop', { reason: 'Removed entries are deleted by hand.' });
        return { outcome: 'manual' };
      }
      const r = await runStep(h, step);
      if (r.outcome === 'saved') { await h.act('saved'); await h.pace(); continue; }
      if (r.outcome === 'dropped') { await h.act('drop', { reason: r.reason }); return { outcome: 'manual' }; }
      if (r.outcome === 'paused') { await h.act('pause', { interrupt: r.interrupt }); return { outcome: 'paused' }; }
      await h.act('drop', { reason: 'Stopped by you.' });
      return { outcome: 'stopped' };
    }
  }

  // ---- the page ----

  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const labelOf = (el) => el.value && /^(button|submit)$/i.test(el.type || '') ? el.value : (el.getAttribute('aria-label') || el.textContent);

  /** Buttons on the page whose label is exactly an allowed press of this kind. */
  function buttons(root, kind) {
    return [...root.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]')]
      .filter((el) => visible(el) && !el.disabled && allowedPress(labelOf(el)) === kind);
  }

  /** The one place a click happens. Refuses any label that is not the allowed kind. */
  function press(el, kind) {
    if (!el || allowedPress(labelOf(el)) !== kind) return false;
    el.click();
    return true;
  }

  /** Text the site shows when a save fails (LinkedIn: <p> inside div[aria-live=assertive]). */
  function readValidation(root) {
    return [...root.querySelectorAll('[aria-live="assertive"], [role="alert"]')]
      .map((el) => el.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
  }

  /**
   * createPage(env): env = { doc, url(), sleep(ms), pace(), stopped(), interrupt(), fillEntry(step),
   *   checkEntry(step), formRoot(), saveTimeout, listTries, listWait }
   * fillEntry fills the open form and returns { ok, reason }. checkEntry reads back and returns
   * { ok, mismatches }; the page-level list read-back helper below can serve it.
   */
  function createPage(env) {
    const sleep = env.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const root = () => (env.formRoot ? env.formRoot() : env.doc) || env.doc;
    const shareUrl = (u) => /\/edit\/forms\/next-action\//.test(u);

    // Leave the share prompt with Skip only. Post now and Next are never pressed.
    async function leaveShare() {
      const skip = buttons(env.doc, 'skip')[0];
      if (skip) { press(skip, 'skip'); await sleep(300); return true; }
      return false;
    }

    async function save(step) {
      const btn = buttons(root(), 'save')[0];
      if (!btn) return { ok: false, reason: 'No Save button found on the form' };
      const before = env.url();
      press(btn, 'save');
      const limit = env.saveTimeout ?? 8000;
      for (let t = 0; t <= limit; t += 250) {
        await sleep(250);
        const bad = readValidation(env.doc);
        if (bad) return { ok: false, reason: bad };
        if (shareUrl(env.url())) { await leaveShare(); return { ok: true }; }
        if (env.url() !== before) return { ok: true };
        if (!buttons(root(), 'save').length && ![...env.doc.querySelectorAll('[role="dialog"] input, [role="dialog"] textarea')].some(visible)) return { ok: true };
      }
      return { ok: false, reason: 'The site gave no answer after Save' };
    }

    return {
      stopped: env.stopped,
      interrupt: env.interrupt,
      pace: env.pace,
      fill: (step) => env.fillEntry(step),
      save,
      readBack: (step) => env.checkEntry(step),
      leaveShare,
    };
  }

  /**
   * Read back from a list page: the entry's edit link must be there. The list renders a few
   * seconds late, so look again a few times. `prefix` is the link's aria-label start, `name` the entry.
   */
  async function readBackRows(doc, prefix, name, { tries = 6, wait = 1500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    const want = norm(prefix + ' ' + name);
    for (let i = 0; i < tries; i++) {
      const hit = [...doc.querySelectorAll('a[aria-label]')].some((a) => norm(a.getAttribute('aria-label')).startsWith(want));
      if (hit) return { ok: true, mismatches: [] };
      await sleep(wait);
    }
    return { ok: false, mismatches: [name] };
  }

  globalThis.ResumechoAuto = { allowedPress, runStep, runLoop, createPage, readBackRows, readValidation, buttons, press };
})();

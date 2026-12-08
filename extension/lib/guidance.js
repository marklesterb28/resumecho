// Guidance (ticket 06): tells the user about prompts on a site that are not plain fields (nuances),
// and answers "is this job already on my profile?" from the user's own entry list.
//
// Plain script (no import or export): loaded as a content script before guide.js, and imported by
// the tests. It sets globalThis.ResumechoGuidance.
//
// What it never does: click anything on the page, read anyone else's profile, or send page text
// anywhere. It reads the text of the open form to pick which advice to show; it reads the entry
// list only when the user presses "Check", and only on the page the site notes name as the user's
// own list. Everything stays in this tab; the only message it sends is the request for its
// settings, which carry no page text.
(() => {
  // ---- pure helpers ----

  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const same = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };

  /**
   * The nuances whose `appears` pattern is found in the text of the open form. A nuance marked
   * `dialogOnly` (a photo editor, say) shows only inside an open dialog, never from page text.
   */
  function activeNuances(nuances, text, inDialog = true) {
    const out = [];
    for (const n of nuances || []) {
      if (n.dialogOnly && !inDialog) continue;
      try { if (new RegExp(n.appears, 'i').test(text || '')) out.push(n); } catch { /* a bad pattern shows nothing */ }
    }
    return out;
  }

  /** True when the text looks like the add or edit work experience form. */
  const isWorkForm = (text) => /\b(add|edit) (experience|position)\b|company name|employment type/i.test(text || '');

  /** "2021-2023" or "2021-present" for the Job line; empty when the start year is unknown. */
  function yearRange(job) {
    if (!job?.startYear) return '';
    return `${job.startYear}-${job.endYear || 'present'}`;
  }

  /**
   * The control a nuance is about: the deepest visible element inside `root` whose text matches
   * the nuance's `appears` pattern. Null when none is found (the tip then shows in the stack).
   */
  function findAnchor(root, nuance, skip) {
    let re;
    try { re = new RegExp(nuance.appears, 'i'); } catch { return null; }
    const hit = (el) => !(skip && (skip === el || skip.contains(el))) && el.textContent.length < 300 && re.test(el.textContent);
    for (const el of root.querySelectorAll('*')) {
      if (!hit(el) || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
      if ([...el.children].some(hit)) continue; // a deeper element matches: use that one
      if (el.getClientRects().length > 0) return el;
    }
    return null;
  }

  /** "exists", "differs" or "not found" for one job against the entries read from the site. */
  function compareJob(entries, job) {
    let best = { status: 'not found' };
    for (const e of entries || []) {
      const company = same(e.company, job.company);
      const title = same(e.title, job.title);
      const year = !!e.startYear && !!job.startYear && Number(e.startYear) === Number(job.startYear);
      if (company && title && year) return { status: 'exists', entry: e };
      if ((company || title) && best.status === 'not found') {
        best = { status: 'differs', entry: e, diffs: [!company && 'company', !title && 'title', !year && 'start year'].filter(Boolean) };
      }
    }
    return best;
  }

  /** One line of advice for a job and its comparison. */
  function worthLine(job, result) {
    if (!job) return 'No jobs in your master profile to compare.';
    if (!result) return '';
    if (result.status === 'exists') return 'Already on the site: nothing to add.';
    if (result.status === 'differs') return `Something differs (${result.diffs.join(', ')}): worth fixing so your profile tells one story.`;
    return `Not on the site yet: worth adding ${job.title} at ${job.company}${job.startYear ? ` (${job.startYear})` : ''}.`;
  }

  /** Entries (title, company, start year) from a list of experience items. Reads text only. */
  function readEntries(root) {
    const out = [];
    for (const li of root.querySelectorAll('li')) {
      const lines = String(li.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean)
        .filter((s, i, a) => s !== a[i - 1]); // sites repeat each line for screen readers
      const dateLine = lines.find((s) => /\b(19|20)\d{2}\b/.test(s));
      if (lines.length < 2 || !dateLine) continue;
      out.push({ title: lines[0], company: lines[1].split(/\s+[·•]\s+/)[0], startYear: Number(dateLine.match(/\b(19|20)\d{2}\b/)[0]) });
    }
    return out;
  }

  // ---- the page widget ----

  const CSS = `
    * { box-sizing: border-box; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .stack { pointer-events: none; position: fixed; left: 16px; bottom: 56px; width: 320px; display: flex; flex-direction: column; gap: 8px; }
    .alert, .panel, .tab { pointer-events: auto; }
    .alert, .panel { background: #0a1d12; color: #d9f7e4; border: 1px solid #4fae74; border-radius: 10px; padding: 8px 10px; box-shadow: 0 8px 24px rgba(0,0,0,.35); }
    .alert.skip { border-color: #ffb02e; }
    .alert.beside { position: fixed; width: 260px; font-size: 12px; }
    .alert b, .panel b { color: #8cffb2; } .alert.skip b { color: #ffb02e; }
    .alert .x { float: right; margin-left: 8px; }
    .panel { display: none; } .panel.open { display: block; }
    .tab { position: fixed; left: 16px; bottom: 16px; }
    button { border: 1px solid #2f6b47; background: #04110a; color: #d9f7e4; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
    button.primary { background: #8cffb2; border-color: #4fae74; color: #04110a; }
    button:focus-visible { outline: 2px solid #8cffb2; }
    .row { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; } .s { color: #b9dcc6; font-size: 12px; margin: 4px 0; }
    .result { margin-top: 6px; padding: 6px 8px; border-radius: 6px; background: #12301f; color: #8cffb2; font-size: 12px; }
    .result.warn { background: #2e2410; color: #ffb02e; }`;

  /**
   * Show nuance alerts and the Guide widget on this page. `send` asks the background for the
   * settings ({ok, nuances, jobs, entryList}). Returns { refresh }.
   * `mode` is 'closed' on real pages (the site's scripts cannot reach the UI); tests pass 'open'.
   */
  function mount({ send, doc = document, loc = location, mode = 'closed' }) {
    let cfg = null;
    let entries = null; // read once on the user's click; "Next job" reuses it
    let jobIndex = 0;
    let resultText = null;
    const dismissed = new Set();

    const host = doc.createElement('resumecho-guide');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    const root = host.attachShadow({ mode });
    root.innerHTML = `<style>${CSS}</style><div class="stack"></div><button class="tab" type="button" aria-expanded="false">Guide</button>`;
    const stack = root.querySelector('.stack');
    const tab = root.querySelector('.tab');
    const panel = doc.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Resumecho guide');
    for (const n of [tab, stack]) n.addEventListener('mousedown', (e) => { if (e.target.tagName !== 'BUTTON') e.preventDefault(); });

    const mk = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

    // The open form: the top dialog, else the whole page. Its text picks the advice; it is not kept or sent.
    function formEl() {
      const dialogs = [...doc.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]')].filter((d) => !host.contains(d) && d !== host && d.getClientRects().length > 0);
      return dialogs[dialogs.length - 1] || doc.body;
    }
    function layer() {
      const open = [...doc.querySelectorAll('dialog[open]')].filter((d) => { try { return d.matches(':modal'); } catch { return false; } });
      return open[open.length - 1] || doc.documentElement;
    }
    const key = (n) => `${n.where}|${n.what}`;

    const activeNow = () => { const f = formEl(); return activeNuances(cfg?.nuances, f.innerText || '', f !== doc.body); };

    // Put a tip beside the control it is about: to the right when there is room, else under it.
    function place(a, anchor) {
      const r = anchor.getBoundingClientRect();
      const w = 260;
      const right = r.right + 10 + w <= (doc.defaultView?.innerWidth || 1024);
      a.style.left = `${Math.max(8, right ? r.right + 10 : r.left)}px`;
      a.style.top = `${Math.max(8, right ? r.top : r.bottom + 6)}px`;
    }
    const placed = []; // [alert, anchor] pairs, moved again on scroll and resize

    function renderAlerts(active) {
      stack.replaceChildren();
      placed.length = 0;
      const form = formEl();
      for (const n of active) {
        if (dismissed.has(key(n))) continue;
        const a = mk('div', n.safeToAct ? 'alert' : 'alert skip');
        a.setAttribute('role', 'note');
        const x = mk('button', 'x', 'Dismiss');
        x.type = 'button';
        x.addEventListener('click', () => { dismissed.add(key(n)); a.remove(); renderPanel(); });
        a.append(x, mk('b', '', `${n.where}: `), doc.createTextNode(`${n.what} ${n.advice}`));
        const anchor = findAnchor(form, n, host);
        if (anchor) { a.classList.add('beside'); place(a, anchor); placed.push([a, anchor]); }
        stack.append(a);
      }
      stack.append(panel);
    }
    const win = doc.defaultView;
    const reflow = () => { for (const [a, el] of placed) if (el.isConnected) place(a, el); };
    win?.addEventListener('scroll', reflow, true);
    win?.addEventListener('resize', reflow);

    function renderPanel() {
      panel.replaceChildren(mk('b', '', 'Resumecho guide'));
      const formText = formEl().innerText || '';
      const active = activeNow();
      if (active.length) {
        for (const n of active) { const p = mk('div', 's'); p.append(mk('b', '', `${n.where}: `), doc.createTextNode(`${n.what} ${n.advice}`)); panel.append(p); }
      } else panel.append(mk('div', 's', 'Nothing here that needs explaining.'));

      const jobs = cfg?.jobs || [];
      const job = jobs[jobIndex % (jobs.length || 1)];
      const workForm = isWorkForm(formText);
      if (workForm || resultText) {
        const range = yearRange(job);
        panel.append(mk('div', 's', job ? `Job: ${job.title} · ${job.company}${range ? ` · ${range}` : ''}` : worthLine(null)));
      }
      if (job) {
        const row = mk('div', 'row');
        const check = mk('button', 'primary', 'Check on my profile');
        check.type = 'button';
        check.addEventListener('click', () => doCheck());
        row.append(check);
        if (jobs.length > 1) {
          const next = mk('button', '', 'Next job');
          next.type = 'button';
          next.addEventListener('click', () => { jobIndex = (jobIndex + 1) % jobs.length; resultText = null; if (entries) show(job2()); else renderPanel(); });
          row.append(next);
        }
        panel.append(row);
      }
      if (resultText) panel.append(mk('div', resultText.warn ? 'result warn' : 'result', resultText.text));
    }
    const job2 = () => (cfg?.jobs || [])[jobIndex];

    function show(job) {
      const r = compareJob(entries, job);
      resultText = { text: `${r.status[0].toUpperCase()}${r.status.slice(1)}. ${worthLine(job, r)}`, status: r.status };
      renderPanel();
    }

    // The only place the entry list is read: the user pressed Check, on the user's own list page.
    function doCheck() {
      const job = job2();
      const pages = (cfg?.entryList?.pages || []).map((p) => new RegExp(p));
      if (!pages.some((re) => re.test(loc.pathname))) {
        resultText = { warn: true, text: 'Open your own Experience list on this site first, then press Check again.' };
        return renderPanel();
      }
      entries = readEntries(doc);
      show(job);
    }

    tab.addEventListener('click', () => {
      const open = panel.classList.toggle('open');
      tab.setAttribute('aria-expanded', String(open));
      if (open) renderPanel();
    });

    async function refresh() {
      if (!cfg) {
        try { cfg = await send({ type: 'resumecho:guidance', url: loc.href }); } catch { cfg = null; }
        if (!cfg?.ok) { cfg = null; return; }
      }
      const l = layer();
      if (host.parentNode !== l) l.append(host);
      renderAlerts(activeNow());
    }
    return { refresh };
  }

  globalThis.ResumechoGuidance = { norm, activeNuances, compareJob, worthLine, readEntries, mount };
})();

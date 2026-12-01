// Reads a job ad off the page the user is looking at, for the "Save this job" button.
// A plain script (no import/export) that runs next to inline.js and defines one global,
// ResumechoJob. It is given the per-site `job` data from site-notes.js, so a site change is a
// data change. It reads only the title, company and ad text, only when the user clicks Save,
// and never clicks, fills or submits anything on the site.
globalThis.ResumechoJob = (() => {
  const clean = (s) => String(s ?? '').replace(/\r/g, '').replace(/[ \t\f\v ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  // The first selector that finds an element with text wins; a selector the browser rejects is skipped.
  // "@title[n]" is not a selector: it takes part n of the page title split on " | " (LinkedIn's page title
  // is "Job title | Company | LinkedIn" while its markup has no stable class names). A "(3) " count is dropped.
  function fromTitle(doc, sel) {
    if (sel === '@title') return clean(String(doc.title || '').replace(/^\(\d+\)\s*/, '').replace(/ [-|] Upwork$/i, '')); // the whole page title
    const m = /^@title\[(\d+)\]$/.exec(sel);
    if (!m) return null;
    const parts = String(doc.title || '').replace(/^\(\d+\)\s*/, '').split(' | ');
    return parts.length >= 3 ? clean(parts[Number(m[1])]) : '';
  }

  function pick(doc, selectors) {
    for (const sel of selectors || []) {
      const viaTitle = fromTitle(doc, sel);
      if (viaTitle !== null) { if (viaTitle) return viaTitle; continue; }
      let el = null;
      try { el = doc.querySelector(sel); } catch { /* bad selector: try the next */ }
      const t = clean(el && (el.innerText ?? el.textContent));
      if (t) return t;
    }
    return '';
  }

  function urlMatches(job, url) {
    let u;
    try { u = new URL(url); } catch { return false; }
    const where = u.pathname + u.search;
    return (job.pages || []).some((src) => { try { return new RegExp(src, 'i').test(where); } catch { return false; } });
  }

  /** True on a job page the user can save: the URL looks like a job and the page shows a title. */
  function isJobPage(job, url, doc) {
    if (!job || !urlMatches(job, url)) return false;
    if (job.paste) return true; // OnlineJobs.ph: nothing is read, the user pastes the ad in
    return !!pick(doc, job.title);
  }

  /** What the page shows: { title, company, adText, url }. Fields the page does not show come back empty. */
  // The job's own link, for a page whose address does not say which job is open (a side panel on a
  // list page). The first `link` selector that finds an element with an href wins; relative links
  // resolve against the page address.
  function pickLink(doc, selectors, url) {
    for (const sel of selectors || []) {
      let el = null;
      try { el = doc.querySelector(sel); } catch { /* bad selector: try the next */ }
      const href = el && el.getAttribute && el.getAttribute('href');
      if (!href) continue;
      try { return new URL(href, url).href.split('#')[0]; } catch { /* not a link */ }
    }
    return '';
  }

  function read(job, url, doc) {
    return { title: pick(doc, job.title), company: pick(doc, job.company), adText: pick(doc, job.ad), url: String(url).split('#')[0], link: pickLink(doc, job.link, url) };
  }

  return { isJobPage, read, urlMatches };
})();

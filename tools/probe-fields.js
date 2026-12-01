// Read-only probe for live edit pages: lists visible editable fields, their labels,
// and which FIELD_FINDERS entry would pick each one. Paste into the page console
// (or run through a browser tool). It types nothing and saves nothing.
(() => {
  const F = {
    headline: [/^headline/i, /^title/i, /professional title/i],
    about: [/^about/i, /^summary/i, /overview/i, /personal summary/i, /description/i],
    title: [/^title/i, /job title/i, /role/i, /position/i],
    company: [/company/i, /organi[sz]ation/i, /employer/i],
    description: [/description/i, /summary/i, /responsibilit/i],
    location: [/location/i, /city/i],
  };
  const isEd = (el) => el && !el.disabled && !el.readOnly && (el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && /^(text|search|url|email|tel|)$/i.test(el.type || '')) || el.isContentEditable);
  const vis = (el) => el.getClientRects().length > 0;
  const labelsOf = (el) => {
    const p = [];
    if (el.labels) for (const l of el.labels) p.push(l.innerText);
    p.push(el.getAttribute('aria-label'));
    const by = el.getAttribute('aria-labelledby');
    if (by) for (const id of by.split(/\s+/)) p.push(document.getElementById(id)?.innerText);
    p.push(el.getAttribute('placeholder'));
    const g = el.parentElement?.closest('div, fieldset, li, section');
    const hd = g?.querySelector('label, legend, h2, h3, span');
    if (hd && hd !== el) p.push(hd.innerText);
    p.push(el.name, el.id);
    return p.map((s) => (s || '').trim()).filter(Boolean);
  };
  const scopes = [...document.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"]')].filter(vis);
  scopes.push(document);
  const fields = [];
  for (const sc of scopes) for (const el of sc.querySelectorAll('textarea, input, [contenteditable="true"], [contenteditable=""]')) {
    if (!isEd(el) || !vis(el) || fields.some((f) => f.el === el)) continue;
    fields.push({ el, inDialog: sc !== document, labels: labelsOf(el).map((s) => s.slice(0, 40)), max: el.maxLength > 0 ? el.maxLength : null,
      tag: el.tagName + (el.isContentEditable ? '[ce]' : '') });
  }
  const pick = {};
  for (const [k, rs] of Object.entries(F)) {
    const f = fields.find((x) => x.labels.some((l) => rs.some((r) => r.test(l))));
    pick[k] = f ? fields.indexOf(f) : null;
  }
  return JSON.stringify({ dialogs: scopes.length - 1, fields: fields.map(({ el, ...f }, i) => ({ i, ...f })), pick });
})();

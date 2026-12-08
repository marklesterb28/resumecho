// Interruption detector for guided runs (ticket 04, BRIEF §3 "Pauses on interruptions, never
// forces"). Plain script, no import/export: it runs as a content script before inline.js and
// is also pulled into run.js with a side-effect import. It sets globalThis.ResumechoInterrupts.
//
// detect(page, hooksOrSite) is a pure function. `page` is what the content script reads:
//   { url, text, signInForm, formExpected }
// It returns { kind, message } for the first matching hook, or null. Hooks are data (HOOKS
// below), so an unconfirmed one can be changed without touching the logic. A hook matches when
// any of its `url` fragments is in the URL, any of its `text` fragments is in the page text
// (case-insensitive), or `signInForm` is set and the page shows a sign-in form. A hook with
// `needsForm` only counts while the run expects a form to be open.
(function () {
  const KINDS = ['checkpoint', 'signin', 'discard', 'wrongpage', 'error'];

  const hooksFor = (name, o = {}) => [
    { kind: 'checkpoint', url: o.checkpointUrl || ['/checkpoint', '/captcha', '/challenge'], text: o.checkpointText || ['security check', 'verify you are human', 'are you a robot'], confirmed: false,
      message: `${name} wants a security check. Solve it in the page yourself, then press Continue.` },
    { kind: 'signin', url: o.signinUrl || ['/login', '/signin', '/uas/login'], signInForm: true, confirmed: false,
      message: `${name} asks you to sign in. Sign in yourself, then press Continue.` },
    { kind: 'discard', text: ['discard changes'], confirmed: true,
      message: `${name} is asking whether to discard changes. Choose in the page (No thanks keeps your edits), then press Continue.` },
    { kind: 'wrongpage', url: ['/overlay/'], needsForm: true, confirmed: true,
      message: `${name} opened a different page than the form this step needs. Go back to the form, then press Continue.` },
    { kind: 'error', text: ['something went wrong', 'try again'], confirmed: false,
      message: `${name} shows an error. Wait a moment or fix it in the page, then press Continue.` },
  ];

  const HOOKS = {
    linkedin: hooksFor('LinkedIn', { checkpointText: ["let's do a quick security check"] }),
    indeed: hooksFor('Indeed'),
    upwork: hooksFor('Upwork'),
    seek: hooksFor('SEEK'),
    onlinejobs: hooksFor('OnlineJobs.ph'),
  };

  function matches(h, p) {
    if (h.needsForm && !p.formExpected) return false;
    const url = String(p.url || '').toLowerCase();
    const text = String(p.text || '').toLowerCase();
    if ((h.url || []).some((u) => url.includes(u))) return true;
    if ((h.text || []).some((t) => text.includes(t.toLowerCase()))) return true;
    return !!(h.signInForm && p.signInForm);
  }

  /** First interruption on this page, or null. `hooks` is a site id or a hook list. */
  function detect(page, hooks) {
    const list = Array.isArray(hooks) ? hooks : HOOKS[hooks] || [];
    for (const h of list) if (matches(h, page || {})) return { kind: h.kind, message: h.message };
    return null;
  }

  globalThis.ResumechoInterrupts = { KINDS, HOOKS, detect };
})();

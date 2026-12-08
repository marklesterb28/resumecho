// Content script for the nuance alerts and the Guide widget (ticket 06). Runs on the sites the
// user turned on, after lib/guidance.js, which does the work. It clicks nothing on the page.
(() => {
  if (globalThis.__resumechoGuide || !globalThis.ResumechoGuidance) return;
  globalThis.__resumechoGuide = true;
  const g = globalThis.ResumechoGuidance.mount({ send: (m) => chrome.runtime.sendMessage(m) });
  g.refresh();
  // Forms open and close without a page load, so look again now and then.
  setInterval(() => g.refresh(), 1500);
})();

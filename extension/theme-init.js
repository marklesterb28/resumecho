// Runs before first paint so the saved theme shows with no flash. Reads the copy kept in page storage.
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('resumecho:theme') || '{}');
    var d = document.documentElement;
    if (p.theme === 'plain') d.setAttribute('data-theme', 'plain');
    if (p.mode === 'light' || p.mode === 'dark') d.setAttribute('data-mode', p.mode);
  } catch (e) { /* default look */ }
})();

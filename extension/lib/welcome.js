// When to show the welcome screen. Pure, so it can be tested without a browser.
// It shows by itself only on the very first open (no profile, never dismissed),
// or when the user asks for it again from the About tab (`reopened`).
export function shouldShowWelcome({ profile, settings, reopened = false } = {}) {
  if (reopened) return true;
  return !profile && !(settings && settings.welcomeSeen);
}

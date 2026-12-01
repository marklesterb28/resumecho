// The short "what does allowing a site mean" note on each site's panel. Pure, so it is tested
// without a browser. Shown only where the browser can ask for site access (not in the preview page).
export function siteHelp(siteName, { available = true, allowed = false } = {}) {
  if (!available) return null;
  return {
    title: `Allowing ${siteName} (optional)`,
    lines: [
      `Ticking "on the page" for ${siteName} adds a small fill button inside the form on that site. You do not need it: "Open edit page" and "Show fields" work without it.`,
      `Your browser asks you to allow ${siteName} first. Only that one site is allowed, and Resumecho does nothing there until you press the button.`,
      allowed
        ? `You can remove the access any time: untick "on the page" in the table above.`
        : `You can say no, and you can remove the access later by unticking "on the page".`,
    ],
  };
}

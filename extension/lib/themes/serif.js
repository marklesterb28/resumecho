// Serif theme: classic book-style resume, centred name, small-caps headings. ATS-safe.
import { buildBody, resolveStyle, wrap } from './shared.js';

const DEFAULTS = { font: 'serif', accent: '#1f4e79' };

export function render(profile = {}, options) {
  const s = resolveStyle(options, DEFAULTS);
  const css = `
.rc-resume { font: 11.5pt/1.45 ${s.stack}; color: #111; background: #fff; max-width: 46rem; margin: 0 auto; padding: 1.25rem; }
.rc-resume h1 { font-size: 22pt; font-weight: normal; text-align: center; margin: 0 0 0.15em; color: ${s.accent}; }
.rc-resume h1 ~ .meta { text-align: center; }
.rc-resume h2 { font-size: 11.5pt; font-variant: small-caps; letter-spacing: 0.08em; color: ${s.accent}; border-bottom: 1px solid ${s.accent}; margin: 1.3em 0 0.4em; padding-bottom: 0.1em; }
.rc-resume h3 { font-size: 11.5pt; font-style: italic; margin: 0.8em 0 0.1em; }
.rc-resume p { margin: 0.25em 0; }
.rc-resume .meta { color: #333; }
.rc-resume ul { margin: 0.25em 0; padding-left: 1.3em; }
.rc-resume li { margin: 0.1em 0; }
`;
  return wrap(css, s, buildBody(profile));
}

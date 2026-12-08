// Compact theme: tighter type and spacing so a long career fits fewer pages. ATS-safe.
import { buildBody, resolveStyle, wrap } from './shared.js';

const DEFAULTS = { font: 'sans', accent: '#333333' };

export function render(profile = {}, options) {
  const s = resolveStyle(options, DEFAULTS);
  const css = `
.rc-resume { font: 9.5pt/1.3 ${s.stack}; color: #000; background: #fff; max-width: 48rem; margin: 0 auto; padding: 0.75rem; }
.rc-resume h1 { font-size: 16pt; margin: 0 0 0.1em; color: ${s.accent}; }
.rc-resume h2 { font-size: 10pt; text-transform: uppercase; letter-spacing: 0.05em; color: ${s.accent}; border-bottom: 1px solid ${s.accent}; margin: 0.8em 0 0.25em; padding-bottom: 0.1em; }
.rc-resume h3 { font-size: 9.5pt; margin: 0.5em 0 0; }
.rc-resume p { margin: 0.15em 0; }
.rc-resume .meta { color: #333; }
.rc-resume ul { margin: 0.15em 0; padding-left: 1.1em; }
.rc-resume li { margin: 0.05em 0; }
`;
  return wrap(css, s, buildBody(profile));
}

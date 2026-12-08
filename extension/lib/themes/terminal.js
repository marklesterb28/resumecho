// Terminal-mono theme: monospace on white, for tech readers. ATS-safe: real text, no tables,
// no images. "Departure Mono" is named first in the stack but only applies when the host page
// already loads it (the app does; an exported file falls back to the system monospace).
// Headings stay standard words; any decoration is CSS only, so it never enters the text layer.
import { buildBody, resolveStyle, wrap } from './shared.js';

const DEFAULTS = { font: 'terminal', accent: '#1f6b3a' };

export function render(profile = {}, options) {
  const s = resolveStyle(options, DEFAULTS);
  const css = `
.rc-resume { font: 10pt/1.5 ${s.stack}; color: #111; background: #fff; max-width: 50rem; margin: 0 auto; padding: 1rem; }
.rc-resume h1 { font-size: 18pt; font-weight: normal; margin: 0 0 0.2em; color: ${s.accent}; }
.rc-resume h2 { font-size: 10.5pt; font-weight: normal; text-transform: uppercase; letter-spacing: 0.1em; color: ${s.accent}; border-bottom: 1px dashed ${s.accent}; margin: 1.3em 0 0.4em; padding-bottom: 0.15em; }
.rc-resume h3 { font-size: 10pt; margin: 0.8em 0 0.1em; }
.rc-resume p { margin: 0.25em 0; }
.rc-resume .meta { color: #333; }
.rc-resume ul { margin: 0.25em 0; padding-left: 1.4em; }
.rc-resume li { margin: 0.1em 0; }
`;
  return wrap(css, s, buildBody(profile));
}

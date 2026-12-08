// Theme registry. A theme is { id, name, render(profile, options) -> html string }.
// The contract matches JSON Resume themes: pure function, one HTML string, no DOM, no I/O.
import { render as plain } from './plain.js';
import { render as compact } from './compact.js';
import { render as serif } from './serif.js';
import { render as terminal } from './terminal.js';

const THEMES = [
  { id: 'plain', name: 'Plain', render: plain },
  { id: 'compact', name: 'Compact', render: compact },
  { id: 'serif', name: 'Serif', render: serif },
  { id: 'terminal', name: 'Terminal', render: terminal },
];

export function listThemes() {
  return THEMES.slice();
}

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) || null;
}

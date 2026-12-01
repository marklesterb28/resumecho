// The first-run checklist bar and the small "what is this tab for" empty-state note.
import { h } from './ui.js';

export function checklistBar(c, { onGo, onClose }) {
  if (!c.show) return null;
  return h('div', { class: 'note checklist', role: 'region', 'aria-label': 'Getting started' },
    h('strong', {}, c.allDone ? 'You are all set up.' : `Getting started: ${c.doneCount} of ${c.items.length} done`),
    h('ul', { class: 'checks' }, c.items.map((i) => h('li', {},
      h('span', { 'aria-hidden': 'true' }, i.done ? '✓ ' : '○ '),
      i.done ? h('span', { class: 'muted' }, i.label) : h('a', { href: `#${i.tab}`, onclick: () => onGo(i) }, i.label)))),
    h('div', { class: 'row' }, h('span', { class: 'spacer' }), h('button', { onclick: onClose }, c.allDone ? 'Close' : 'Hide this list')));
}

export function emptyState(title, text, buttons = []) {
  return h('div', { class: 'panel empty' }, h('h3', { style: 'margin-top:0' }, title), h('p', {}, text),
    buttons.length ? h('div', { class: 'row' }, buttons.map(([t, fn, primary]) => h('button', { class: primary ? 'primary' : '', onclick: fn }, t))) : null);
}

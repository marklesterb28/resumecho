// The welcome and trust screen shown to a first-time user.
import { h } from './ui.js';

export function welcomeScreen({ onSample, onImport, onSkip }) {
  return h('div', { class: 'panel welcome' },
    h('h2', {}, 'Welcome to Resumecho'),
    h('p', { class: 'lead' }, 'Keep one resume on your computer and fill it into your job-site profiles, one click at a time.'),
    h('ul', {}, [
      'Everything stays on this computer. Nothing is sent anywhere.',
      'There is no account to make and nothing to pay to start.',
      'You press Save on every site. Resumecho never does it for you.',
    ].map((t) => h('li', {}, t))),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: onSample }, 'Try the sample profile'),
      h('button', { onclick: onImport }, 'Import my resume'),
      h('button', { onclick: onSkip }, 'Skip')),
    h('p', { class: 'small muted' }, 'The sample is a made-up person, so you can look around before using your own details.'));
}

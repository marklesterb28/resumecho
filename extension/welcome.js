// The welcome and trust screen shown to a first-time user.
import { h } from './ui.js';

export function welcomeScreen({ onSample, onImport, onSkip }) {
  return h('div', { class: 'panel welcome' },
    h('h2', {}, 'Welcome to Resumecho'),
    h('p', { class: 'lead' }, 'Keep one resume on your computer and fill it into your job-site profiles, one click at a time.'),
    h('ul', {}, [
      'Everything stays on this computer. Nothing is sent anywhere.',
      'There is no account to make and nothing to pay to start.',
      'You choose how much it does: fill on your click and you press Save, or automatic mode, which fills and presses Save for you, one site at a time, after you accept that site\'s risk notice.',
      'It never presses Apply, Send or Connect, and never signs in or solves a captcha for you.',
    ].map((t) => h('li', {}, t))),
    h('ol', { class: 'welcome-steps' }, [
      'Add your resume: import it or try the sample.',
      'Check it on the Profile tab, and fix what the yellow tags point out.',
      'Read the advice on the Profile tab, and match your resume to a job ad (optional).',
      'Sync tab: allow the sites you use, then fill by hand or start automatic mode.',
    ].map((t) => h('li', {}, t))),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: onSample }, 'Try the sample profile'),
      h('button', { onclick: onImport }, 'Import my resume'),
      h('button', { onclick: onSkip }, 'Skip')),
    h('p', { class: 'small muted' }, 'The sample is a made-up person, so you can look around before using your own details.'));
}

// The global reminders switch shown at the top of the Applications tab.
import { h, toast } from './ui.js';
import * as R from './lib/reminders.js';

const perms = typeof chrome !== 'undefined' ? chrome.permissions : undefined;

export async function reminderPanel(draw) {
  const s = await R.loadSettings();
  const granted = await R.hasPermission(perms);
  const box = h('input', { type: 'checkbox', checked: s.enabled && granted, onchange: async (e) => {
    const on = e.target.checked;
    // Permission is asked here, on the click, the first time reminders are turned on.
    if (on && !(await R.requestPermission(perms))) {
      toast(perms ? 'Reminders need permission for notifications and alarms.' : 'Reminders work in the installed extension, not in this preview.');
      e.target.checked = false; return;
    }
    await R.saveSettings({ enabled: on });
    draw();
  } });
  return h('div', { class: 'panel row' }, h('label', {}, box, ' Remind me on follow-up days'),
    h('span', { class: 'small muted' }, 'A notification on the day, from this computer. Turn a single application off in its Edit form.'));
}

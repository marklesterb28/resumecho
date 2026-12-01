// The first-run checklist. Pure, so it can be tested without a browser. Every tick comes from
// real state: the profile, the "reviewed" flag, the preferred roles and the saved sync snapshots.
import { preferredRoles } from './fit.js';

export function checklist({ profile, settings, snapshots } = {}) {
  const items = [
    { id: 'profile', label: 'Add your profile', tab: 'profile', done: !!profile },
    { id: 'review', label: 'Look it over and fix anything that is wrong', tab: 'profile', done: !!(settings && settings.profileReviewed) },
    { id: 'roles', label: 'Pick up to 3 roles you want (on the Profile tab)', tab: 'profile', done: !!profile && preferredRoles(profile).length > 0 },
    { id: 'sync', label: 'Fill one job site and mark it as synced', tab: 'sync', done: Object.keys(snapshots || {}).length > 0 },
  ];
  const doneCount = items.filter((i) => i.done).length;
  return { show: !!profile && !(settings && settings.checklistDismissed), items, doneCount, allDone: doneCount === items.length };
}

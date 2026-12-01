// Weekly summary for the Applications tab (docs/specs/application-tracker.md, ticket 7).
// Pure functions over the tracker state; nothing here touches the page or storage.
const DAY = 86400000;
const OPEN = ['saved', 'applied', 'interview'];
export const STALE_DAYS = 14;

const within = (t, from, now) => t !== null && t >= from && t <= now;

/**
 * Summarise the tracker. Returns:
 *  byStatus   count per status
 *  applied    {7, 30}  applications whose applied date falls in the last 7 / 30 days
 *  moved      {7, 30}  interviews, offers, replies (interview+offer+rejected) whose record
 *             last changed in that window. The tracker keeps no status history, so this is
 *             "currently at this status and changed recently", an honest approximation.
 *  followUpsDue  open applications whose follow-up date is today or earlier (oldest first)
 *  stale      applied/interview applications untouched for STALE_DAYS or more (oldest first)
 */
export function weeklySummary(state, now = Date.now()) {
  const items = state?.items ?? [];
  const byStatus = {};
  for (const i of items) byStatus[i.status] = (byStatus[i.status] || 0) + 1;

  const windows = [7, 30];
  const applied = {};
  const moved = {};
  for (const w of windows) {
    const from = now - w * DAY;
    applied[w] = items.filter((i) => within(i.appliedAt, from, now)).length;
    const recent = items.filter((i) => within(i.updatedAt, from, now));
    moved[w] = {
      interviews: recent.filter((i) => i.status === 'interview').length,
      offers: recent.filter((i) => i.status === 'offer').length,
      replies: recent.filter((i) => ['interview', 'offer', 'rejected'].includes(i.status)).length,
    };
  }

  const followUpsDue = items
    .filter((i) => OPEN.includes(i.status) && i.followUpAt !== null && i.followUpAt <= now)
    .sort((a, b) => a.followUpAt - b.followUpAt);
  const staleBefore = now - STALE_DAYS * DAY;
  const stale = items
    .filter((i) => (i.status === 'applied' || i.status === 'interview') && i.updatedAt <= staleBefore)
    .sort((a, b) => a.updatedAt - b.updatedAt);

  return { total: items.length, byStatus, applied, moved, followUpsDue, stale };
}

/** Saved ad text: how many applications keep one, and roughly how many characters. */
export function adTextUsage(state) {
  const withAd = (state?.items ?? []).filter((i) => i.adText);
  return { count: withAd.length, chars: withAd.reduce((n, i) => n + i.adText.length, 0) };
}

/** Remove the saved ad text from the given statuses (default: finished ones). Nothing else changes. */
export function pruneAdText(state, statuses = ['rejected', 'withdrawn'], now = Date.now()) {
  let removed = 0;
  const items = state.items.map((i) => {
    if (!i.adText || !statuses.includes(i.status)) return i;
    removed++;
    return { ...i, adText: '', updatedAt: now };
  });
  return { state: { ...state, items }, removed };
}

// Missing-data report: what each signed-in site asks for that the master profile does not have,
// grouped by site and then by entry (a job, a degree, a language). Pure; shown before a run.
import { SITES, SITE_IDS } from './sites.js';
import { render } from './renderers.js';
import { datesFor } from './date-detail.js';

/**
 * [{ site, siteName, required, optional, entries: [{ entry, group, items: Gap[] }] }]
 * Sites you are not signed in to, and sites with no gaps, are left out.
 */
export function missingReport(profile, settings = {}) {
  const report = [];
  for (const id of SITE_IDS) {
    if (!settings.signedIn?.[id]) continue;
    const { missing } = render(profile, id, { dates: datesFor(settings, id) });
    if (!missing.length) continue;
    const byEntry = new Map();
    for (const gap of missing) {
      if (!byEntry.has(gap.entry)) byEntry.set(gap.entry, { entry: gap.entry, group: gap.group || gap.entry, items: [] });
      byEntry.get(gap.entry).items.push(gap);
    }
    report.push({
      site: id,
      siteName: SITES[id].name,
      required: missing.filter((g) => g.required).length,
      optional: missing.filter((g) => !g.required).length,
      entries: [...byEntry.values()],
    });
  }
  return report;
}

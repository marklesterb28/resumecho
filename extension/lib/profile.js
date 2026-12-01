// Master profile helpers. The profile is JSON Resume (https://jsonresume.org/schema)
// plus two extension points:
//   item["x-sites"][siteId]            per-item overrides for one site, e.g. { name: "Cognizant" } or { skip: true }
//   profile["x-resumecho"].sites[id] per-site profile overrides: headline, summary, skills, languages, editUrl, ...
import { slug } from './text.js';

/** Basic shape check. Returns a list of problems (empty = fine). */
export function validate(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') return ['Profile is not a JSON object.'];
  if (!profile.basics?.name) errors.push('basics.name is missing.');
  for (const key of ['work', 'skills', 'certificates', 'projects', 'education', 'languages']) {
    if (profile[key] !== undefined && !Array.isArray(profile[key])) errors.push(`${key} must be a list.`);
  }
  (profile.work || []).forEach((w, i) => {
    if (!w.name) errors.push(`work[${i}] has no company name.`);
    if (!w.position) errors.push(`work[${i}] (${w.name || '?'}) has no position.`);
    if (!w.startDate) errors.push(`work[${i}] (${w.name || '?'}) has no startDate.`);
  });
  return errors;
}

/** Profile-level settings for one site. */
export function siteSettings(profile, siteId) {
  return profile?.['x-resumecho']?.sites?.[siteId] || {};
}

/** An item as one site should see it: overrides merged in, or null when skipped. */
export function forSite(item, siteId) {
  const o = item?.['x-sites']?.[siteId];
  if (o?.skip) return null;
  return o ? { ...item, ...o } : item;
}

/** Stable key for a work entry, so diffs survive reordering. */
export function workKey(w) {
  return `work:${slug(w.name)}:${w.startDate || ''}`;
}

/** Flat skill names: per-site override list, or every keyword in skills[]. */
export function skillNames(profile, siteId) {
  const override = siteSettings(profile, siteId).skills;
  if (override) return override;
  return (profile.skills || []).flatMap((s) => (s.keywords?.length ? s.keywords : [s.name]));
}

/** Newest first, current roles first. */
export function sortedWork(profile) {
  return [...(profile.work || [])].sort((a, b) => {
    const ea = a.endDate || '9999', eb = b.endDate || '9999';
    return eb.localeCompare(ea) || (b.startDate || '').localeCompare(a.startDate || '');
  });
}

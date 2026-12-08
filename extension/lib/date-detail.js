// Date detail toggle (BRIEF §3). The user picks how much of a date goes to a site. The choice
// only ever reduces detail: it never invents a month or day the profile does not have.

export const DATE_CHOICES = [
  { id: 'full', label: 'Full date' },
  { id: 'month-year', label: 'Month and year' },
  { id: 'year', label: 'Year only' },
];
export const DEFAULT_DATE_CHOICE = 'month-year';

/** The date choice for a site: its own setting, else the default one, else month and year. */
export function datesFor(settings, siteId) {
  return settings?.datesBySite?.[siteId] || settings?.dates || DEFAULT_DATE_CHOICE;
}

/**
 * The date to fill for a profile date, as "YYYY-MM-DD", "YYYY-MM" or "YYYY".
 * `form` is the most detail the site's form can take: 'full' or 'month-year' (LinkedIn).
 * Returns { value, warning }. A profile date with no month fills the year and warns
 * "no month known", whatever the choice.
 */
export function dateDetail(iso, choice, form = 'month-year') {
  const [year, month, day] = String(iso || '').split('-');
  if (!year) return { value: '', warning: '' };
  if (!month) return { value: year, warning: 'no month known' };
  const pick = DATE_CHOICES.some((c) => c.id === choice) ? choice : DEFAULT_DATE_CHOICE;
  if (pick === 'year') return { value: year, warning: '' };
  if (pick === 'full' && form === 'full' && day) return { value: `${year}-${month}-${day.slice(0, 2)}`, warning: '' };
  return { value: `${year}-${month}`, warning: '' };
}

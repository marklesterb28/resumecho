// Prefill an application from a pasted job ad: job title, company, site, link.
// Rules only (no AI); the user reviews and edits every value before saving.
import { analyzeAd } from './match.js';
import { SITES, siteForUrl } from './sites.js';

const LABEL = /^\s*(?:company(?: name)?|employer|organi[sz]ation|hiring company)\s*[:\-–]\s*(.+)$/i;
const TITLE_LABEL = /^\s*(?:job\s*title|position|role|title)\s*[:\-–]\s*/i;
const clean = (s) => s.replace(/\s+/g, ' ').trim();

export function prefillFromAd(adText) {
  const text = String(adText || '');
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let title = analyzeAd(text).title.replace(TITLE_LABEL, '');
  let company = '';

  for (const l of lines) { const m = l.match(LABEL); if (m) { company = clean(m[1]); break; } }

  const at = title.match(/^(.{3,}?)\s+(?:at|@)\s+(.{2,})$/i);
  if (at) { title = at[1]; company ||= clean(at[2]); }

  if (!company) {
    // LinkedIn-style: second non-empty line is "Company · Location".
    const second = lines.filter(Boolean)[1] || '';
    const m = second.match(/^([^·|•]{2,60}?)\s*[·|•]\s*\S/);
    if (m) company = clean(m[1]);
  }

  const url = (text.match(/https?:\/\/[^\s<>"')]+/) || [''])[0].replace(/[.,;]+$/, '');
  let site = url ? siteForUrl(url)?.name || '' : '';
  if (!site) {
    const named = Object.values(SITES).find((s) => text.toLowerCase().includes(s.name.toLowerCase()) && !s.name.includes('/'));
    site = named ? named.name : '';
  }
  return { title: title.length > 120 ? '' : clean(title), company, site, url };
}

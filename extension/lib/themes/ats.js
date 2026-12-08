// ATS gate for rendered resume HTML. Pure: atsCheck(html) -> { ok, issues: string[] }.
// Structure is checked here; the heading rule is the linter's own `ats-heading` rule, reused.
import { RULES } from '../lint.js';

const HEADING_RULE = RULES.find((r) => r.id === 'ats-heading');
const BAD_TAGS = /<(table|img|svg|canvas|object|embed|iframe|script|link|video|audio|picture)\b/gi;
const GLYPHS = /[•▪■□◆►●○◦▶★✓✔→]/;

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');

/** Visible text of the HTML: style blocks and tags removed, entities decoded. */
export function visibleText(html) {
  return decode(html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function atsCheck(html) {
  const issues = [];
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const markup = html.replace(/<style[\s\S]*?<\/style>/gi, '');

  for (const m of new Set([...markup.matchAll(BAD_TAGS)].map((x) => x[1].toLowerCase()))) {
    issues.push(`Contains <${m}>: ATS parsers can drop or scramble it. Use plain text and paragraphs.`);
  }
  // Attributes and CSS only: a URL typed as resume text is fine.
  const attrs = markup.replace(/>[^<]*</g, '><');
  if (/https?:\/\/|\bsrc\s*=|\bhref\s*=/i.test(attrs) || /https?:\/\/|url\(|@import|@font-face/i.test(css)) {
    issues.push('Loads or links to a remote resource (URL, url(), @import or @font-face). The file must be self-contained.');
  }
  if (/column-count|column-width|(^|[;{\s])columns\s*:|display\s*:\s*(grid|table|flex)|float\s*:\s*(left|right)|position\s*:\s*(absolute|fixed)/i.test(css)) {
    issues.push('CSS makes more than one column or floats or positions text. Keep a single column.');
  }
  if (/::?(before|after)[^{]*\{[^}]*content\s*:\s*(?!(\s*(none|normal|""|''|;|\}))|\s*["']\s*["'])/i.test(css)) {
    issues.push('Text is generated in a ::before or ::after pseudo-element; ATS parsers do not read it.');
  }
  const text = visibleText(html);
  if (GLYPHS.test(text)) issues.push('Special bullet or symbol characters in the text. Use plain text.');

  const headings = Object.fromEntries([...markup.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m, i) => [`section ${i + 1}`, decode(m[1].replace(/<[^>]+>/g, '')).trim()]));
  for (const f of HEADING_RULE.check({ 'x-resumecho': { headings } })) {
    issues.push(`Unusual section heading "${f.text}": ${HEADING_RULE.fix}`);
  }
  return { ok: issues.length === 0, issues };
}

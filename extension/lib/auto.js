// Automatic run (level A), ticket 07, BRIEF §3. Level A is opt-in per site: the user reads that
// site's risk notice, ticks "I understand", and only then does the site's mode count as 'auto'.
// The acceptance is stored with a hash of the site's terms line, so a changed line asks again.
//
// Pure functions over the settings object ({ modes, autoNotice, ... }); they return new settings.
// Nothing here touches a page. The page code is auto-page.js.
import { SITES } from './sites.js';

const BASE_WARNING = 'Automatic mode fills your own profile form and presses Save for you, at a human pace. ' +
  'The site may treat this as automation, so your account could be restricted or banned. ' +
  'Resumecho never presses Apply, Submit application, Send, Connect or Post now. Stop leaves the form as it is.';
const STRICT_WARNING = BASE_WARNING + ' This site\'s terms ban "automated means" outright, so this is the highest-risk setting. ' +
  'Turn it on only if you accept that risk for this account.';

/** Small stable hash of a string (not security: it only detects a changed terms line). */
export function termsHash(text) {
  let h = 5381;
  for (const ch of String(text || '')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

const strict = (id) => SITES[id]?.mode === 'copy';

/** What the notice screen shows for a site: { site, terms, warning, strict, hash }. */
export function noticeFor(id) {
  const s = SITES[id];
  const isStrict = strict(id);
  const warning = isStrict ? STRICT_WARNING : BASE_WARNING;
  return { site: s.name, terms: s.terms, warning, strict: isStrict, hash: termsHash(s.terms) };
}

export const isAccepted = (settings, id) => !!SITES[id] && settings?.autoNotice?.[id] === noticeFor(id).hash;

/** "I understand": store the acceptance and move the site to level A. */
export function acceptNotice(settings = {}, id) {
  return {
    ...settings,
    modes: { ...settings.modes, [id]: 'auto' },
    autoNotice: { ...settings.autoNotice, [id]: noticeFor(id).hash },
  };
}

/** Back to the site's default level. The notice shows again before A can be switched on. */
export function stopAuto(settings = {}, id) {
  const modes = { ...settings.modes };
  delete modes[id];
  const autoNotice = { ...settings.autoNotice };
  delete autoNotice[id];
  return { ...settings, modes, autoNotice };
}

/** The level a site really runs at: A only with an accepted notice, otherwise its own default (never A). */
export function effectiveMode(settings, id) {
  const chosen = settings?.modes?.[id] || SITES[id].mode;
  if (chosen !== 'auto') return chosen;
  if (isAccepted(settings, id)) return 'auto';
  return SITES[id].mode === 'auto' ? 'fill' : SITES[id].mode;
}

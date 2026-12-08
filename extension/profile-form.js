// The profile as a form: used by the import review screen and by the Profile tab editor.
//
// profileForm({ profile, base, conf }) -> { el, read }
//   profile  what the fields show (an imported draft, or the saved profile)
//   base     the saved profile whose extra data must survive (per-site settings,
//            credential IDs, fields the form does not show); may be null
//   conf     { path: 'low' } marks from the importer; fields with 'low' get a "check" chip
// read() returns a full profile: the form's sections on top of `base`, with every field the
// form does not show carried over from the matching item (same role, same certificate name...).
import { h, chip } from './ui.js';
import { workKey } from './lib/profile.js';
import { MAX_PREFERRED_ROLES, preferredRoles } from './lib/fit.js';

const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const cells = (s) => s.split('|').map((x) => x.trim());
// Split "a, b (c, d), e" at commas that are not inside brackets: ["a", "b (c, d)", "e"].
const splitList = (s) => {
  const out = []; let depth = 0; let cur = '';
  for (const ch of String(s)) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
};
const compact =(o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));

// onRoleAction(kind, savedRole): optional; adds Advice and Tailor buttons to each role.
export function profileForm({ profile, base = null, conf = {}, onRoleAction = null }) {
  const low = (path) => conf[path] === 'low';

  const input = (label, value, path, { area = false, rows = 3, placeholder = '' } = {}) => {
    const el = area
      ? h('textarea', { rows, 'data-path': path, placeholder }, value || '')
      : h('input', { type: 'text', value: value || '', 'data-path': path, placeholder });
    const lab = h('label', { class: `rv-field${low(path) ? ' low' : ''}` },
      h('span', {}, label, low(path) ? chip('check', 'warn') : null), el);
    if (low(path)) lab.append(fixRow(lab, el));
    return lab;
  };

  // Beside every yellow "check" tag: what it means and two buttons. Nothing changes until the user edits.
  function fixRow(lab, el) {
    const row = h('div', { class: 'fixrow' },
      h('span', { class: 'small muted' }, 'The importer was not sure it read this right. Compare with the original on the left. Fix it if wrong, or press "This is right".'),
      h('button', { type: 'button', class: 'small', onclick: () => { el.focus(); el.scrollIntoView?.({ block: 'center' }); } }, 'Fix this'),
      h('button', { type: 'button', class: 'small', onclick: () => { lab.classList.remove('low'); lab.querySelector('.chip')?.remove(); row.remove(); } }, 'This is right'));
    return row;
  }

  const basics = profile.basics || {};
  const basicsBox = h('fieldset', {}, h('legend', {}, 'About you'),
    input('Name', basics.name, 'basics.name'),
    input('Headline', basics.label, 'basics.label'),
    h('div', { class: 'rv-two' }, input('Email', basics.email, 'basics.email'), input('Phone', basics.phone, 'basics.phone')),
    h('div', { class: 'rv-two' }, input('Website', basics.url, 'basics.url'), input('Location', basics.location?.city, 'basics.location')),
    input('LinkedIn / other profile URLs (one per line)', (basics.profiles || []).map((p) => p.url).join('\n'), 'basics.profiles', { area: true, rows: 2 }),
    input('Summary', basics.summary, 'basics.summary', { area: true, rows: 5 }));

  // Preferred roles (site-adaptive tailoring, BRIEF §9): up to 3. Each site's text puts the
  // roles, bullets and skills that match them first. Only used to order and trim: the words
  // here never appear in any site's text.
  const roles = preferredRoles(profile).length ? preferredRoles(profile) : preferredRoles(base);
  const rolesBox = h('fieldset', { class: 'rv-roles' }, h('legend', {}, `Preferred roles (up to ${MAX_PREFERRED_ROLES})`),
    h('p', { class: 'muted' }, 'The jobs you want next. Each site then lists your most related roles, bullets and skills first, and leaves out the least related ones when a field is too long. Nothing here is added to your profile text.'),
    ...Array.from({ length: MAX_PREFERRED_ROLES }, (_, i) => h('div', { class: 'rv-two' },
      input(`Role ${i + 1}`, roles[i]?.title, `preferredRoles.${i}.title`, { placeholder: i ? '' : 'e.g. IT Support Analyst' }),
      input('Keywords for it (optional, comma separated)', (roles[i]?.keywords || []).join(', '), `preferredRoles.${i}.keywords`, { placeholder: i ? '' : 'e.g. Microsoft 365, Active Directory' }))));

  const workList = h('div');
  let added = 0;
  // "Job 1", "Job 2"... in the order shown; renumbered after any add, move or remove.
  function renumber() {
    [...workList.querySelectorAll('[data-role]')].forEach((box, n) => {
      const t = box.querySelector('[data-path$=".position"]')?.value.trim();
      box.querySelector('legend').textContent = `Job ${n + 1}${t ? ` · ${t}` : ''}`;
    });
  }
  // Grow a textarea to fit its text, so nothing is hidden behind a scrollbar.
  function grow(ta) {
    ta.style.height = 'auto';
    if (ta.scrollHeight > 0) ta.style.height = `${ta.scrollHeight + 2}px`; // 0 while the form is not on screen yet
  }
  const roleBox = (w, i) => {
    const box = h('fieldset', { class: 'rv-role' },
      h('legend', {}, 'Job'),
      h('div', { class: 'rv-two' }, input('Job title', w.position, `work.${i}.position`), input('Company', w.name, `work.${i}.name`)),
      h('div', { class: 'rv-three' }, input('Location', w.location, `work.${i}.location`),
        input('Start (YYYY-MM)', w.startDate, `work.${i}.startDate`), input('End (empty = present)', w.endDate, `work.${i}.endDate`)),
      input('Intro line (optional)', w.summary, `work.${i}.summary`),
      input('Bullets (one per line)', (w.highlights || []).join('\n'), `work.${i}.highlights`, { area: true, rows: Math.min(8, (w.highlights || []).length + 1) }),
      h('div', { class: 'row' },
        onRoleAction ? h('button', { type: 'button', class: 'small', 'data-act': 'advice', onclick: () => onRoleAction('advice', JSON.parse(box.dataset.orig)) }, 'Advice') : null,
        onRoleAction ? h('button', { type: 'button', class: 'small', 'data-act': 'tailor', onclick: () => onRoleAction('tailor', JSON.parse(box.dataset.orig)) }, 'Tailor to a job') : null,
        h('button', { type: 'button', class: 'small', onclick: () => { box.previousElementSibling && box.previousElementSibling.before(box); renumber(); } }, 'Move up'),
        h('button', { type: 'button', class: 'small', onclick: () => { box.nextElementSibling && box.nextElementSibling.after(box); renumber(); } }, 'Move down'),
        h('button', { type: 'button', class: 'small', onclick: () => { box.remove(); renumber(); } }, 'Remove this role')));
    box.dataset.role = '1';
    // The item as it was, so fields the form does not show (per-site overrides, URLs) are kept.
    box.dataset.orig = JSON.stringify(w);
    return box;
  };
  (profile.work || []).forEach((w) => workList.append(roleBox(w, added++)));
  const workBox = h('fieldset', {}, h('legend', {}, `Experience (${(profile.work || []).length} roles)`), workList,
    h('button', { type: 'button', onclick: () => { workList.append(roleBox({ highlights: [] }, added++)); renumber(); } }, 'Add a role'));

  // Skills, certifications and education each get their own box, with the column order spelled out.
  const skillsBox = h('fieldset', {}, h('legend', {}, 'Skills'),
    h('p', { class: 'muted' }, 'Put each group on its own line, like "Support tools: Jira, Active Directory". Skills with no group can sit on one line, separated by commas.'),
    input('Skills', (profile.skills || []).map((s) => `${s.name}: ${(s.keywords || []).join(', ')}`).join('\n'), 'skills', { area: true, rows: 5 }));
  const certBox = h('fieldset', {}, h('legend', {}, 'Certifications'),
    h('p', { class: 'muted' }, 'One per line, in this order: title | issuer | date | link. Write "in progress" instead of a date if you have not finished it.'),
    input('Certifications', (profile.certificates || []).map((c) => [c.name, c.issuer || '', c.date || (c['x-inProgress'] ? 'in progress' : ''), c.url || ''].join(' | ')).join('\n'), 'certificates', { area: true, rows: 4 }));
  const eduBox = h('fieldset', {}, h('legend', {}, 'Education'),
    h('p', { class: 'muted' }, 'One per line, in this order: school | area of study | degree | start | end. If you finished college, you do not need to list high school.'),
    input('Education', (profile.education || []).map((e) => [e.institution, e.area || '', e.studyType || '', e.startDate || '', e.endDate || ''].join(' | ')).join('\n'), 'education', { area: true, rows: 2 }));
  const otherBox = h('fieldset', {}, h('legend', {}, 'Languages and projects'),
    input('Languages (Language: level)', (profile.languages || []).map((l) => `${l.language}: ${l.fluency || ''}`).join('\n'), 'languages', { area: true, rows: 2 }),
    input('Projects (Name | URL | Description)', (profile.projects || []).map((p) => [p.name, p.url || '', p.description || ''].join(' | ')).join('\n'), 'projects', { area: true, rows: 3 }));
  for (const [key, box] of [['certificates', certBox], ['education', eduBox]]) {
    if (!Object.keys(conf).some((p) => p.startsWith(`${key}.`))) continue;
    box.querySelector(`[data-path="${key}"]`).parentElement.classList.add('low');
    const lab = box.querySelector(`[data-path="${key}"]`).parentElement;
    lab.querySelector('span').append(chip('check', 'warn'));
    lab.append(fixRow(lab, lab.querySelector('[data-path]')));
  }

  // No preferred roles yet: suggest your most recent distinct job titles. Nothing is filled until
  // you press "Use these"; "Skip" removes the suggestion.
  const titles = [...new Set((profile.work || []).map((w) => (w.position || '').trim()).filter(Boolean))].slice(0, MAX_PREFERRED_ROLES);
  if (!roles.length && titles.length) {
    const note = h('div', { class: 'suggest' },
      h('p', {}, chip('suggested by Resumecho', 'warn'), ` From your most recent jobs: ${titles.join(', ')}. This is a guess from your resume, not something you wrote.`),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'small', onclick: () => {
          titles.forEach((t, i) => { const f = rolesBox.querySelector(`[data-path="preferredRoles.${i}.title"]`); if (f) f.value = t; });
          note.remove();
        } }, 'Use these'),
        h('button', { type: 'button', class: 'small', onclick: () => note.remove() }, 'Skip')));
    rolesBox.querySelector('p').after(note);
  }

  const el = h('form', { class: 'rv-form', onsubmit: (e) => e.preventDefault() }, basicsBox, rolesBox, workBox, skillsBox, certBox, eduBox, otherBox);
  renumber();
  el.addEventListener('input', (e) => {
    if (e.target.matches?.('textarea[data-path$=".highlights"]')) grow(e.target);
    if (e.target.matches?.('[data-path$=".position"]')) renumber();
  });
  const growAll = () => el.querySelectorAll('textarea[data-path$=".highlights"]').forEach(grow);
  growAll();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(growAll).observe(el); // sizes are known only once it is attached

  function read() {
    const v = (path) => el.querySelector(`[data-path="${path}"]`)?.value.trim() ?? '';
    // Start from the saved profile so sections the form does not show (awards, volunteer,
    // per-site settings...) are kept as they are.
    const p = structuredClone(base || {});
    if (profile['x-resumecho'] && !p['x-resumecho']) p['x-resumecho'] = structuredClone(profile['x-resumecho']);

    const oldBasics = base?.basics || {};
    const oldProfiles = oldBasics.profiles || profile.basics?.profiles || [];
    p.basics = { ...oldBasics, name: v('basics.name'), label: v('basics.label'), email: v('basics.email'), summary: v('basics.summary') };
    for (const k of ['phone', 'url']) { if (v(`basics.${k}`)) p.basics[k] = v(`basics.${k}`); else delete p.basics[k]; }
    p.basics.location = v('basics.location') ? { ...(oldBasics.location || {}), city: v('basics.location') } : {};
    p.basics.profiles = lines(v('basics.profiles')).map((url) => oldProfiles.find((x) => x.url === url) ||
      ({ network: /linkedin/i.test(url) ? 'LinkedIn' : /github/i.test(url) ? 'GitHub' : 'Website', url }));

    const preferred = Array.from({ length: MAX_PREFERRED_ROLES }, (_, i) => ({
      title: v(`preferredRoles.${i}.title`),
      keywords: splitList(v(`preferredRoles.${i}.keywords`)),
    })).filter((r) => r.title).map((r) => (r.keywords.length ? r : { title: r.title }));
    if (preferred.length) p['x-resumecho'] = { ...(p['x-resumecho'] || {}), preferredRoles: preferred };
    else if (p['x-resumecho']) delete p['x-resumecho'].preferredRoles;

    // Roles: form fields on top of the item they came from; if that item has no per-site
    // overrides, take them from the saved role with the same company + start date.
    const oldX = new Map((base?.work || []).filter((w) => w['x-sites']).map((w) => [workKey(w), w['x-sites']]));
    p.work = [...el.querySelectorAll('[data-role]')].map((box) => {
      const f = (suffix) => box.querySelector(`[data-path$=".${suffix}"]`).value.trim();
      const w = { ...JSON.parse(box.dataset.orig || '{}'), name: f('name'), position: f('position'), startDate: f('startDate'), highlights: lines(f('highlights')) };
      for (const k of ['endDate', 'location', 'summary']) { if (f(k)) w[k] = f(k); else delete w[k]; }
      if (!w['x-sites'] && oldX.has(workKey(w))) w['x-sites'] = oldX.get(workKey(w));
      return w;
    }).filter((w) => w.name || w.position);

    // Lists: keep extra fields (credential IDs, levels, per-site overrides) when an item still
    // matches by name. Fields the form shows always come from the form, so clearing one sticks.
    const SHOWN = {
      skills: ['name', 'keywords'], certificates: ['name', 'issuer', 'date', 'url', 'x-inProgress'],
      education: ['institution', 'area', 'studyType', 'startDate', 'endDate'], languages: ['language', 'fluency'],
      projects: ['name', 'url', 'description'],
    };
    const keepFor = (section) => (list, old, key) => list.map((x) => {
      const o = (old || []).find((y) => y[key] && y[key] === x[key]);
      if (!o) return x;
      // Same key order as before, so an exported profile shows no noise in a diff.
      const merged = { ...o };
      for (const k of SHOWN[section]) if (!(k in x)) delete merged[k];
      return Object.assign(merged, x);
    });
    const from = (key) => [...(base?.[key] || []), ...(profile[key] || [])];
    p.skills = keepFor('skills')(lines(v('skills')).map((l) => {
      const m = l.match(/^([^:]+):\s*(.*)$/);
      return m ? { name: m[1].trim(), keywords: splitList(m[2]) } : { name: 'Skills', keywords: splitList(l) };
    }), from('skills'), 'name');
    p.certificates = keepFor('certificates')(lines(v('certificates')).map((l) => {
      const [name, issuer, date, url] = cells(l);
      const c = compact({ name, issuer, url });
      if (/in progress/i.test(date || '')) c['x-inProgress'] = true; else if (date) c.date = date;
      return c;
    }), from('certificates'), 'name');
    p.education = keepFor('education')(lines(v('education')).map((l) => {
      const [institution, area, studyType, startDate, endDate] = cells(l);
      return compact({ institution, area, studyType, startDate, endDate });
    }), from('education'), 'institution');
    p.languages = keepFor('languages')(lines(v('languages')).map((l) => {
      const [language, ...rest] = l.split(':');
      return { language: language.trim(), fluency: rest.join(':').trim() };
    }), from('languages'), 'language');
    p.projects = keepFor('projects')(lines(v('projects')).map((l) => {
      const [name, url, ...rest] = cells(l);
      return compact({ name, url, description: rest.join(' | ') });
    }), from('projects'), 'name');
    return p;
  }

  return { el, read };
}

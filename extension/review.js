// Review screen for an imported resume: original on the left, the parsed profile as an
// editable form on the right. Fields the parser was unsure of are highlighted.
// Nothing is saved until the user presses Save.
import { h } from './ui.js';
import { workKey } from './lib/profile.js';
import { profileForm } from './profile-form.js';

// Where the text a field holds appears in the original: its first words, whitespace-tolerant.
export function findInOriginal(text, value, from = 0) {
  const first = String(value || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  const words = first.split(/\s+/).slice(0, 8);
  while (words.length >= 2 || (words.length === 1 && words[0].length > 3)) {
    const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c)).join('\\s+'), 'i');
    const m = re.exec(text.slice(from));
    if (m) return { start: from + m.index, end: from + m.index + m[0].length };
    words.pop();
  }
  return null;
}

export function reviewScreen({ imported, fileName, current, onSave, onCancel }) {
  const { profile: draft, confidence: conf, notes } = imported.result;
  const lowCount = Object.keys(conf).length;
  const { el: form, read } = profileForm({ profile: draft, base: current, conf });

  const status = h('div');
  const grid = h('div', { class: 'rv-grid' });
  const pre = h('pre', { class: 'value' }, imported.text);
  const orig = h('details', { class: 'rv-orig', open: true }, h('summary', {}, 'Original text (click to hide)'), pre);
  // Highlight, in the original, the text of the field being edited.
  // A field of job N is searched for after where job N's title appears, so a year or
  // place shared with an earlier job is not highlighted there.
  function anchorFor(path) {
    const n = /^work\.(\d+)\./.exec(path || '');
    if (!n) return 0;
    let from = 0;
    for (let i = 0; i <= Number(n[1]); i++) {
      const pos = form.querySelector(`[data-path="work.${i}.position"]`);
      const hit = pos && findInOriginal(imported.text, pos.value, from);
      if (hit) from = i === Number(n[1]) ? hit.start : hit.end;
    }
    return from;
  }
  function mark(value, path) {
    const hit = findInOriginal(imported.text, value, anchorFor(path));
    if (!hit) return pre.replaceChildren(imported.text);
    const m = h('mark', {}, imported.text.slice(hit.start, hit.end));
    pre.replaceChildren(imported.text.slice(0, hit.start), m, imported.text.slice(hit.end));
    m.scrollIntoView({ block: 'center' });
  }
  const lineAt = (t) => t.value.slice(0, t.selectionStart ?? 0).split('\n').length - 1;
  const onField = (e) => {
    const t = e.target;
    if (!orig.open || !t.matches?.('input:not([type=checkbox]):not([type=radio]), textarea')) return;
    mark(t.matches('textarea') ? t.value.split('\n')[lineAt(t)] || t.value : t.value, t.dataset?.path);
  };
  form.addEventListener('focusin', onField);
  form.addEventListener('click', onField);
  const saveBtn = h('button', { class: 'primary', type: 'button', onclick: () => {
    const next = read();
    if (!current || saveBtn.dataset.confirmed) return onSave(next, status);
    const oldKeys = new Set((current.work || []).map(workKey));
    const newKeys = new Set(next.work.map(workKey));
    const gone = [...oldKeys].filter((k) => !newKeys.has(k)).length;
    const fresh = [...newKeys].filter((k) => !oldKeys.has(k)).length;
    status.replaceChildren(h('div', { class: 'note warn' },
      `This replaces your current profile: ${current.work?.length || 0} roles become ${next.work.length} (${fresh} new, ${gone} no longer there). Per-site settings are kept for roles that match. Press Save again to confirm, or export your current profile first.`));
    saveBtn.dataset.confirmed = '1';
    saveBtn.textContent = 'Save (replace my profile)';
  } }, 'Save as my profile');

  grid.append(orig, h('div', {}, h('h3', {}, 'What was read'), form));
  orig.addEventListener('toggle', () => grid.classList.toggle('rv-collapsed', !orig.open));

  return h('div', { class: 'review' },
    h('h2', {}, 'Check your imported profile'),
    h('p', { class: 'lead' }, `Read from ${fileName} (${imported.kind}). ${lowCount ? `${lowCount} field${lowCount > 1 ? 's' : ''} the importer was unsure of are marked "check", each with a "Fix this" and a "This is right" button.` : 'Nothing was flagged, but have a look anyway.'} Fix anything that is wrong, then save. Nothing is saved until you do.`),
    notes.map((n) => h('div', { class: 'note warn' }, n)),
    grid,
    h('div', { class: 'row rv-actions' }, saveBtn, h('button', { type: 'button', onclick: onCancel }, 'Cancel')), status);
}

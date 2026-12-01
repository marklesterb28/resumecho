// Review screen for an imported resume: original on the left, the parsed profile as an
// editable form on the right. Fields the parser was unsure of are highlighted.
// Nothing is saved until the user presses Save.
import { h } from './ui.js';
import { workKey } from './lib/profile.js';
import { profileForm } from './profile-form.js';

export function reviewScreen({ imported, fileName, current, onSave, onCancel }) {
  const { profile: draft, confidence: conf, notes } = imported.result;
  const lowCount = Object.keys(conf).length;
  const { el: form, read } = profileForm({ profile: draft, base: current, conf });

  const status = h('div');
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

  return h('div', { class: 'review' },
    h('h2', {}, 'Check your imported profile'),
    h('p', { class: 'lead' }, `Read from ${fileName} (${imported.kind}). ${lowCount ? `${lowCount} field${lowCount > 1 ? 's' : ''} the importer was unsure of are marked "check".` : 'Nothing was flagged, but have a look anyway.'} Fix anything that is wrong, then save. Nothing is saved until you do.`),
    notes.map((n) => h('div', { class: 'note warn' }, n)),
    h('div', { class: 'rv-grid' },
      h('div', { class: 'rv-orig' }, h('h3', {}, 'Original'), h('pre', { class: 'value' }, imported.text)),
      h('div', {}, h('h3', {}, 'What was read'), form)),
    h('div', { class: 'row rv-actions' }, saveBtn, h('button', { type: 'button', onclick: onCancel }, 'Cancel')), status);
}

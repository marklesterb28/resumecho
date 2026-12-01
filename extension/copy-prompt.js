// Copy prompt panel (BRIEF section 5, level 2). Builds a prompt the user pastes into a chatbot
// of their choice, then checks the answer they paste back. The app sends nothing anywhere.
//
// copyPromptPanel({ title, intro, build(includeContact) -> prompt, profile, targets, applyLabel, onApply(changes) })
//   changes: [{ slot, text }] for every line the user chose to use
import { h, copy, chip } from './ui.js';
import { checkAnswer } from './lib/prompt.js';

const FLAG_KIND = { ok: 'ok', info: 'info', warn: 'warn', bad: 'bad' };

export function copyPromptPanel({ title, intro, build, profile, targets = [], applyLabel, onApply }) {
  let includeContact = false; // starts at "left out" every time
  let prompt = build(includeContact);

  const toggle = h('button', { type: 'button', class: 'contact-toggle', 'aria-pressed': 'false' });
  const privacy = h('p', { class: 'small' });
  const pre = h('pre', { class: 'value prompt-text', tabindex: '0', 'aria-label': 'Prompt to copy' });
  const meta = h('div', { class: 'small muted' });
  const cutNotes = h('div');
  const answer = h('textarea', { rows: 8, placeholder: 'Paste the chatbot\'s whole answer here…', 'aria-label': 'Chatbot answer' });
  const results = h('div');

  function drawPrompt() {
    prompt = build(includeContact);
    toggle.textContent = `Contact info: ${includeContact ? 'included' : 'left out'}`;
    toggle.setAttribute('aria-pressed', String(includeContact));
    privacy.replaceChildren(
      'The app sends nothing. You copy this text and paste it into a chatbot you pick (ChatGPT, Claude, Gemini, Copilot…), so you are choosing to share it with that service. ',
      includeContact
        ? h('strong', {}, 'Your name, email, phone, address and profile links are included as they are.')
        : h('span', {}, h('strong', {}, 'Your name, email, phone, address and profile links are left out'),
          prompt.placeholders.length ? `: they show as ${prompt.placeholders.map((k) => `[${k}]`).join(', ')} and are put back when you paste the answer in.` : ' (none of them appear in this prompt).'));
    pre.textContent = prompt.text;
    meta.replaceChildren(`${prompt.chars.toLocaleString()} of ${prompt.budget.toLocaleString()} characters`);
    if (prompt.chars > prompt.budget) meta.append(' ', chip('over budget', 'warn'));
    cutNotes.replaceChildren(...prompt.cut.map((c) => h('div', { class: 'note warn small' }, c)));
    if (results.childElementCount) results.replaceChildren(h('div', { class: 'note small' }, 'The prompt changed. Check the answer again.'));
  }

  toggle.addEventListener('click', () => { includeContact = !includeContact; drawPrompt(); });

  function drawResults() {
    if (!answer.value.trim()) { results.replaceChildren(h('div', { class: 'note warn' }, 'Paste the answer first.')); return; }
    const { lines, missingTags } = checkAnswer(prompt, answer.value, profile, { targets });
    const usable = lines.filter((l) => l.slot);
    if (!usable.length) {
      results.replaceChildren(h('div', { class: 'note bad' }, 'No tagged lines found. The answer should have lines like "BULLET 1: …" or "R1-B2: …". Ask the chatbot to answer in that format and paste again.'));
      return;
    }
    // The last answer for a tag wins.
    const byTag = new Map(usable.map((l) => [l.tag, l]));
    const rows = [...byTag.values()].map((l) => {
      const madeUp = l.flags.some((f) => f.kind === 'bad');
      const unchanged = l.flags.some((f) => f.text === 'Unchanged');
      const edit = h('textarea', { rows: Math.min(5, Math.ceil(l.text.length / 90) + 1), 'aria-label': `New text for ${l.tag}` }, l.text);
      const use = h('input', { type: 'checkbox', checked: !madeUp && !unchanged, 'aria-label': `Use the new text for ${l.tag}` });
      const row = h('div', { class: `cp-row${madeUp ? ' bad' : ''}` },
        h('div', { class: 'row' }, h('label', { class: 'row' }, use, h('strong', {}, l.tag)), ...l.flags.map((f) => chip(f.text, FLAG_KIND[f.kind]))),
        l.original ? h('div', { class: 'small muted cp-orig' }, 'Was: ', l.original) : null,
        edit);
      return { row, use, edit, slot: l.slot };
    });
    const madeUpCount = rows.filter((r) => r.row.classList.contains('bad')).length;
    const apply = h('button', { class: 'primary', type: 'button', onclick: () => {
      const changes = rows.filter((r) => r.use.checked && r.edit.value.trim()).map((r) => ({ slot: r.slot, text: r.edit.value.trim() }));
      if (!changes.length) { results.firstChild.prepend(h('div', { class: 'note warn' }, 'Nothing ticked to use. Tick the lines you want, then press again.')); return; }
      const left = changes.filter((c) => /\[[A-Z_ ]+\]/.test(c.text));
      if (left.length && !apply.dataset.confirmed) {
        apply.dataset.confirmed = '1';
        apply.textContent = `${applyLabel} anyway`;
        results.firstChild.prepend(h('div', { class: 'note warn' }, `${left.length} line${left.length > 1 ? 's still have' : ' still has'} a [PLACEHOLDER] to fill in. Edit ${left.length > 1 ? 'them' : 'it'} first, or press again to use as is.`));
        return;
      }
      onApply(changes);
    } }, applyLabel);
    // Wrapped in h() so the null entries are skipped (replaceChildren would print "null").
    results.replaceChildren(h('div', {},
      h('p', { class: 'small' }, `${byTag.size} line${byTag.size === 1 ? '' : 's'} read. Lines with something possibly made up start unticked: use them only if they are true. Edit any line before using it.`),
      madeUpCount ? h('div', { class: 'note bad small' }, `${madeUpCount} line${madeUpCount > 1 ? 's add' : ' adds'} numbers, tools or names that are not in your profile.`) : null,
      missingTags.length ? h('div', { class: 'note warn small' }, `Not answered: ${missingTags.join(', ')} (kept as they are).`) : null,
      ...rows.map((r) => r.row),
      h('div', { class: 'row', style: 'margin-top:8px' }, apply)));
  }

  drawPrompt();
  return h('div', { class: 'panel copy-prompt' },
    h('h3', { style: 'margin-top:0' }, title),
    intro ? h('p', { class: 'small muted' }, intro) : null,
    h('div', { class: 'row' }, toggle), privacy,
    h('div', { class: 'row' }, h('strong', {}, '1. Copy this prompt'), h('span', { class: 'spacer' }), meta),
    cutNotes, pre,
    h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { class: 'primary', type: 'button', onclick: () => copy(prompt.text, 'Prompt') }, 'Copy prompt')),
    h('strong', {}, '2. Paste the answer back'),
    answer,
    h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { type: 'button', onclick: drawResults }, 'Check answer')),
    results);
}

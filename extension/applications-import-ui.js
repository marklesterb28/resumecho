// The CSV import screen for the Applications tab (ticket 6). Three steps in one panel:
// choose a file, check which column is which field, preview the rows. Nothing is saved until
// the last button. Logic is in lib/applications-import.js.
import { h, toast } from './ui.js';
import * as I from './lib/applications-import.js';

/** ctx: { state, onDone(nextState|null) }. onDone(null) means cancelled. */
export function importPanel({ state, onDone }) {
  const box = h('div', { class: 'panel' });
  const s = { header: [], body: [], mapping: [], preview: null };

  const field = (text, ...kids) => h('label', { style: 'display:block;margin-bottom:8px' }, h('div', { class: 'small muted' }, text), ...kids);
  const cancel = () => h('button', { type: 'button', onclick: () => onDone(null) }, 'Cancel');

  function stepFile() {
    box.replaceChildren(
      h('h3', { style: 'margin-top:0' }, 'Import from CSV'),
      h('p', { class: 'small muted' }, 'Choose a CSV file from a spreadsheet or from this app’s own export. You will check the columns and the rows before anything is saved.'),
      h('input', { type: 'file', accept: '.csv,text/csv,text/plain', 'aria-label': 'CSV file', onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const rows = I.parseCSV(await file.text());
        if (rows.length < 2) { toast('That file has no rows to import.'); return; }
        [s.header, ...s.body] = rows;
        s.mapping = I.suggestMapping(s.header);
        stepMap();
      } }),
      h('div', { class: 'row', style: 'margin-top:10px' }, cancel()));
  }

  function stepMap() {
    const sample = s.body[0] || [];
    box.replaceChildren(
      h('h3', { style: 'margin-top:0' }, 'Which column is which?'),
      h('p', { class: 'small muted' }, `${s.body.length} rows found. Resumecho guessed the matches below; change any that are wrong. Columns set to "Ignore" are skipped.`),
      h('table', { style: 'width:100%' },
        h('thead', {}, h('tr', {}, ['Column in your file', 'Example', 'Goes into'].map((t) => h('th', { style: 'text-align:left' }, t)))),
        h('tbody', {}, s.header.map((name, c) => h('tr', {},
          h('td', {}, name || `(column ${c + 1})`),
          h('td', { class: 'small muted' }, String(sample[c] ?? '').slice(0, 40)),
          h('td', {}, h('select', { 'aria-label': `Field for column ${name}`, onchange: (e) => { s.mapping[c] = e.target.value; } },
            [['', 'Ignore'], ...I.IMPORT_FIELDS].map(([v, t]) => h('option', { value: v, selected: v === s.mapping[c] }, t)))))))),
      h('div', { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'primary', type: 'button', onclick: () => {
          if (!s.mapping.includes('title') && !s.mapping.includes('company')) { toast('Pick a column for the job title or the company.'); return; }
          s.preview = I.buildPreview(s.body, s.mapping, state.items);
          stepPreview();
        } }, 'Preview rows'),
        h('button', { type: 'button', onclick: stepFile }, 'Back'), cancel()));
  }

  function stepPreview() {
    const p = s.preview;
    const count = () => p.filter((r) => r.include && !r.errors.length).length;
    const go = h('button', { class: 'primary', type: 'button' });
    const refresh = () => { go.textContent = `Import ${count()} application${count() === 1 ? '' : 's'}`; go.disabled = !count(); };
    const note = (r) => [...r.errors.map((t) => h('div', { class: 'small', style: 'color:var(--bad,#b00020)' }, t)),
      ...r.warnings.map((t) => h('div', { class: 'small muted' }, t)),
      r.duplicate ? h('div', { class: 'small muted' }, 'Looks like one you already have (same link, or same title and company)') : null];
    go.onclick = async () => {
      const { state: next, added } = I.applyImport(state, p);
      toast(`Imported ${added}.`);
      await onDone(next);
    };
    refresh();
    const bad = p.filter((r) => r.errors.length).length; const dup = p.filter((r) => r.duplicate).length;
    box.replaceChildren(
      h('h3', { style: 'margin-top:0' }, 'Check the rows'),
      h('p', { class: 'small muted' }, `${p.length} rows: ${bad} cannot be imported, ${dup} look like duplicates (left unticked). Tick or untick rows to choose what is added.${s.body.length > p.length ? ` Only the first ${p.length} rows are shown.` : ''}`),
      h('div', { style: 'max-height:360px;overflow:auto' }, h('table', { style: 'width:100%' },
        h('thead', {}, h('tr', {}, ['Add', 'Row', 'Title', 'Company', 'Status', 'Applied', 'Notes'].map((t) => h('th', { style: 'text-align:left' }, t)))),
        h('tbody', {}, p.map((r) => h('tr', {},
          h('td', {}, h('input', { type: 'checkbox', checked: r.include, disabled: !!r.errors.length, 'aria-label': `Add row ${r.line}`,
            onchange: (e) => { r.include = e.target.checked; refresh(); } })),
          h('td', {}, String(r.line)),
          h('td', {}, r.fields.title || ''), h('td', {}, r.fields.company || ''),
          h('td', {}, r.fields.status || 'saved'),
          h('td', {}, r.fields.appliedAt ? new Date(r.fields.appliedAt).toISOString().slice(0, 10) : ''),
          h('td', {}, ...note(r))))))),
      h('div', { class: 'row', style: 'margin-top:10px' }, go,
        h('button', { type: 'button', onclick: stepMap }, 'Back'), cancel()));
  }

  stepFile();
  return box;
}

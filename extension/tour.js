// The guided tour bar shown above the tabs after "Try the sample profile".
import { h } from './ui.js';
import { tourView } from './lib/tour.js';

export function tourBar(step, { onNext, onBack, onClose }) {
  const v = tourView(step);
  if (!v) return null;
  return h('div', { class: 'note tour', role: 'region', 'aria-label': 'Guided tour' },
    h('strong', {}, `Quick tour, step ${v.index + 1} of ${v.total}: ${v.title}`),
    h('p', { style: 'margin:4px 0 8px' }, v.text),
    h('div', { class: 'row' },
      v.isFirst ? null : h('button', { onclick: onBack }, 'Back'),
      h('button', { class: 'primary', onclick: onNext }, v.isLast ? 'Finish' : 'Next'),
      h('span', { class: 'spacer' }),
      h('button', { onclick: onClose }, 'Close the tour')));
}

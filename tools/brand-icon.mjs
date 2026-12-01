// Writes the pixel icon (extension/icons/icon.svg): a dark page with a folded corner, a phosphor o,
// and two dimmer afterglow echoes. 16x16 cells, so it is exact at 16, 32, 48 and 128 px.
//   node tools/brand-icon.mjs
import { writeFileSync, mkdirSync } from 'node:fs';

const O = ['..####..', '.######.', '###..###', '##....##', '##....##', '###..###', '.######.', '..####..'];
const HOLE = [[3, 2], [4, 2], [2, 3], [3, 3], [4, 3], [5, 3], [2, 4], [3, 4], [4, 4], [5, 4], [3, 5], [4, 5]];
const C = { g: '#8cffb2', g2: '#4fae74', g3: '#2f6b47', page: '#0a1d12', edge: '#1f4a31', fold: '#357a51' };

const oCells = (dx, dy) => O.flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x + dx, y + dy]] : [])));
const behind = (cells, fronts) => {
  const covered = new Set(fronts.flatMap((dx) => [...oCells(dx, 5), ...HOLE.map(([x, y]) => [x + dx, y + 5])]).map(([x, y]) => `${x},${y}`));
  return cells.filter(([x, y]) => !covered.has(`${x},${y}`));
};
const page = [], edge = [];
for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
  const corner = (x === 0 || x === 15) && (y === 0 || y === 15);
  const cut = x >= 12 && y <= 3 && x - 12 > y;
  if (corner || cut) continue;
  page.push([x, y]);
  if (x === 0 || y === 0 || x === 15 || y === 15 || (x >= 11 && y <= 4 && x - 11 >= y)) edge.push([x, y]);
}
const fold = [[12, 0], [12, 1], [13, 1], [12, 2], [13, 2], [14, 2], [12, 3], [13, 3], [14, 3], [15, 3]];

// one path per colour keeps the file small
const path = (cells, fill) => `<path fill="${fill}" d="${cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')}"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="128" height="128" shape-rendering="crispEdges">
<title>Resumecho</title>
${path(page, C.page)}
${path(edge, C.edge)}
${path(fold, C.fold)}
${path(behind(oCells(7, 5), [1, 4]), C.g3)}
${path(behind(oCells(4, 5), [1]), C.g2)}
${path(oCells(1, 5), C.g)}
</svg>
`;
mkdirSync(new URL('../extension/icons/', import.meta.url), { recursive: true });
writeFileSync(new URL('../extension/icons/icon.svg', import.meta.url), svg);
console.log('extension/icons/icon.svg');

// PDF -> text lines, with Mozilla pdf.js (vendor/pdfjs, Apache-2.0). Runs locally.
// Text items are grouped into lines by their vertical position and joined left to right;
// a wide horizontal gap becomes three spaces, which the parser reads as a column break
// ("Helpdesk Engineer      2025 – present").

let pdfjs;
async function load() {
  if (!pdfjs) {
    pdfjs = await import('../../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

/** Group text items into rows, and each row into segments split at wide gaps. */
function toRows(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5], size = Math.hypot(it.transform[2], it.transform[3]) || 10;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, size * 0.3));
    if (!row) { row = { y, size, items: [] }; rows.push(row); }
    row.items.push({ x, w: it.width, str: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    r.segs = [];
    let seg = null;
    for (const it of r.items) {
      const gap = seg ? it.x - seg.end : 0;
      // Word spaces are about a quarter of the font size; a gap of one full size or more is a layout gap.
      if (!seg || gap > r.size) { seg = { x: it.x, end: it.x + it.w, text: it.str }; r.segs.push(seg); continue; }
      seg.text += gap > r.size * 0.15 && !seg.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' + it.str : it.str;
      seg.end = it.x + it.w;
    }
  }
  return rows;
}

/**
 * Find a second text column: an x position where a segment starts on at least three
 * rows in a row (e.g. "Certifications | Education" side by side). Returns x or null.
 */
function findColumn(rows) {
  const near = (a, b) => Math.abs(a - b) <= 4;
  const minX = Math.min(...rows.map((r) => r.segs[0]?.x ?? Infinity));
  const maxX = Math.max(...rows.map((r) => r.segs[r.segs.length - 1]?.end ?? 0));
  const candidates = rows.flatMap((r) => r.segs.slice(1).map((s) => s.x)).filter((x) => x > minX + (maxX - minX) * 0.3);
  for (const cx of candidates) {
    let run = 0;
    for (const r of rows) {
      run = r.segs.some((s, i) => i > 0 && near(s.x, cx)) ? run + 1 : 0;
      if (run >= 3) return cx;
    }
  }
  return null;
}

export function itemsToLines(items) {
  const rows = toRows(items);
  const col = rows.length ? findColumn(rows) : null;
  const fits = (r) => col !== null && r.segs.every((s) => s.end <= col - 2 || s.x >= col - 4);
  const hasRight = (r) => r.segs.some((s) => s.x >= col - 4);
  const lines = [];
  let lastY = null, lastSize = 10;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    // A bigger vertical gap than usual means a new block: keep an empty line so sections stay apart.
    if (lastY !== null && lastY - r.y > lastSize * 2.2) lines.push('');
    lastY = r.y; lastSize = r.size;
    // Two-column block: a run of rows that all fit the column split and has 3+ rows using the right column.
    if (fits(r)) {
      let j = i;
      while (j < rows.length && fits(rows[j])) j++;
      const block = rows.slice(i, j);
      let run = 0, maxRun = 0;
      for (const b of block) { run = b.segs.some((s, k) => k > 0 && s.x >= col - 4) ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
      // A label/value table ("Skills   Exchange, Teams, ...") is read row by row, not as two columns:
      // its right side holds much more text than its left.
      const avg = (arr) => (arr.length ? arr.reduce((n, s) => n + s.length, 0) / arr.length : 0);
      const lefts = block.flatMap((b) => b.segs.filter((s) => s.end <= col - 2).map((s) => s.text));
      const rights = block.flatMap((b) => b.segs.filter((s) => s.x >= col - 4).map((s) => s.text));
      const labelValue = avg(rights) > 2 * avg(lefts);
      if (maxRun >= 3 && block.some(hasRight) && !labelValue) {
        const left = block.map((b) => b.segs.filter((s) => s.end <= col - 2).map((s) => s.text).join('   ')).filter(Boolean);
        const right = block.map((b) => b.segs.filter((s) => s.x >= col - 4).map((s) => s.text).join('   ')).filter(Boolean);
        lines.push(...left, '', ...right);
        lastY = rows[j - 1].y;
        i = j - 1;
        continue;
      }
    }
    lines.push(r.segs.map((s) => s.text).join('   ').replace(/\s+$/, ''));
  }
  return lines;
}

export async function pdfToLines(buffer) {
  const { getDocument } = await load();
  const task = getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
  const doc = await task.promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    lines.push(...itemsToLines(content.items), '');
  }
  await task.destroy();
  if (!lines.join('').trim()) throw new Error('This PDF has no text layer (it may be a scanned image). Scanned PDFs need text recognition, which this version does not do.');
  return lines;
}

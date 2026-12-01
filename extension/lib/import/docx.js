// DOCX -> text lines, keeping what the resume parser needs: headings and bullets.
// A DOCX is a ZIP; the body is word/document.xml. Parsed with patterns, not a DOM,
// so it runs the same in the browser and in Node tests.
import { readZip, readZipText } from './zip.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? m);

/** document.xml -> [{ text, style, list }] */
export function paragraphsFromXml(xml) {
  const out = [];
  for (const [p] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
    const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] || '';
    const list = /<w:numPr>/.test(p) || /List/i.test(style);
    let text = '';
    for (const [tok, t] of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g)) {
      if (t !== undefined) text += decode(t);
      else text += tok.startsWith('<w:tab') ? '\t' : '\n';
    }
    out.push({ text, style, list });
  }
  return out;
}

/** Paragraphs -> plain lines; list items get a "• " marker, headings stay on their own line. */
export function linesFromParagraphs(paras) {
  const lines = [];
  for (const p of paras) {
    for (const part of p.text.split('\n')) {
      const t = part.replace(/\t+/g, '   ').trim();
      if (!t) { lines.push(''); continue; }
      lines.push(p.list && !/^[•\-*▪◦·]/.test(t) ? `• ${t}` : t);
    }
  }
  return lines;
}

export async function docxToLines(buffer) {
  const zip = readZip(buffer);
  const xml = await readZipText(zip, 'word/document.xml');
  if (!xml) throw new Error('This file has no word/document.xml; it may not be a Word document.');
  return linesFromParagraphs(paragraphsFromXml(xml));
}

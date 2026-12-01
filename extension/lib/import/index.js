// Import any supported file into a draft profile for the review screen.
// Returns { kind, text, result: { profile, confidence, notes } }; nothing is saved here.
import { parseResumeText } from './parse-text.js';
import { docxToLines } from './docx.js';
import { linkedInZipToProfile } from './linkedin.js';

export const ACCEPT = '.pdf,.docx,.txt,.md,.text,.zip,.json';

export async function importFile(name, buffer) {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'json') {
    const profile = JSON.parse(new TextDecoder().decode(buffer));
    return { kind: 'JSON Resume', text: JSON.stringify(profile, null, 2), result: { profile, confidence: {}, notes: [] } };
  }
  if (ext === 'zip') {
    const result = await linkedInZipToProfile(buffer);
    return { kind: 'LinkedIn data export', text: '(LinkedIn export: fields were mapped column by column)', result };
  }
  let lines;
  let kind;
  if (ext === 'pdf') { const { pdfToLines } = await import('./pdf.js'); lines = await pdfToLines(buffer); kind = 'PDF'; }
  else if (ext === 'docx') { lines = await docxToLines(buffer); kind = 'Word document'; }
  else if (ext === 'doc') throw new Error('Old .doc files are not supported. Save it as .docx or PDF first.');
  else { lines = new TextDecoder().decode(buffer).split(/\r?\n/); kind = 'Text'; }
  return { kind, text: lines.join('\n'), result: parseResumeText(lines) };
}

export function importText(text) {
  return { kind: 'Pasted text', text, result: parseResumeText(text) };
}

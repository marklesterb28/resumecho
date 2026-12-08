import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readZip, readZipText } from '../extension/lib/import/zip.js';
import { docxToLines, paragraphsFromXml, linesFromParagraphs } from '../extension/lib/import/docx.js';
import { parseCsv, profileFromLinkedInCsv, linkedInZipToProfile } from '../extension/lib/import/linkedin.js';
import { parseResumeText, normDate, headingOf } from '../extension/lib/import/parse-text.js';
import { itemsToLines } from '../extension/lib/import/pdf.js';
import { validate } from '../extension/lib/profile.js';

/** Build a ZIP in memory: { name: string } -> Uint8Array. Text over 40 chars is deflated. */
function makeZip(files) {
  const enc = new TextEncoder();
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const deflate = raw.length > 40;
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const n = enc.encode(name);
    const local = new Uint8Array(30 + n.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(8, deflate ? 8 : 0, true);
    dv.setUint32(18, data.length, true); dv.setUint32(22, raw.length, true); dv.setUint16(26, n.length, true);
    local.set(n, 30);
    const central = new Uint8Array(46 + n.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    central.set(n, 46);
    locals.push(local, data); centrals.push(central);
    offset += local.length + data.length;
  }
  const cdSize = centrals.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, centrals.length, true); ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, end];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let p = 0; for (const part of parts) { out.set(part, p); p += part.length; }
  return out;
}

const RESUME = `Alex Rivera
IT Support Analyst
alex.rivera@example.com | +64 21 555 0199 | linkedin.com/in/alex-rivera-example
Auckland, New Zealand

Professional Summary
Support analyst with five years on service desks.

Work Experience
IT Support Analyst | Example Health | Remote
Mar 2023 – Present
• Resolve 40 tickets a week across Microsoft 365 and Intune.
• Wrote 25 knowledge-base articles.

Service Desk Agent at Contoso Retail
01/2021 - 02/2023
- Reset passwords and enrolled MFA by phone and chat.

Skills
Microsoft 365: Exchange Online, Teams, Intune
ServiceNow, Active Directory

Certifications
Microsoft 365 Certified: Fundamentals (MS-900) · 2024
AZ-104 Azure Administrator · in progress

Education
Diploma in Information Technology
Example Polytechnic · 2018 – 2020

Languages
English (native), Spanish (conversational)
`;

test('normDate understands common formats', () => {
  assert.equal(normDate('Oct 2021'), '2021-10');
  assert.equal(normDate('September 2020'), '2020-09');
  assert.equal(normDate('Sept 2020'), '2020-09');
  assert.equal(normDate('03/2019'), '2019-03');
  assert.equal(normDate('2021'), '2021');
  assert.equal(normDate('Present'), null);
});

test('headings are recognised with variants', () => {
  assert.equal(headingOf('WORK EXPERIENCE'), 'work');
  assert.equal(headingOf('Licenses & Certifications:'), 'certificates');
  assert.equal(headingOf('Core Competencies'), 'skills');
  assert.equal(headingOf('Led a team of 20 analysts'), null);
});

test('text resume: contact, roles, bullets, skills, certs, education, languages', () => {
  const { profile: p, notes } = parseResumeText(RESUME);
  assert.equal(p.basics.name, 'Alex Rivera');
  assert.equal(p.basics.label, 'IT Support Analyst');
  assert.equal(p.basics.email, 'alex.rivera@example.com');
  assert.equal(p.basics.phone, '+64 21 555 0199');
  assert.equal(p.basics.profiles[0].network, 'LinkedIn');
  assert.match(p.basics.summary, /^Support analyst/);
  assert.equal(p.work.length, 2);
  assert.deepEqual([p.work[0].position, p.work[0].name, p.work[0].location, p.work[0].startDate, p.work[0].endDate], ['IT Support Analyst', 'Example Health', 'Remote', '2023-03', undefined]);
  assert.equal(p.work[0].highlights.length, 2);
  assert.deepEqual([p.work[1].position, p.work[1].name, p.work[1].startDate, p.work[1].endDate], ['Service Desk Agent', 'Contoso Retail', '2021-01', '2023-02']);
  assert.deepEqual(p.skills.map((s) => s.name), ['Microsoft 365', 'Skills']);
  assert.equal(p.certificates[0].issuer, 'Microsoft');
  assert.equal(p.certificates[0].date, '2024');
  assert.equal(p.certificates[1]['x-inProgress'], true);
  assert.equal(p.education[0].institution, 'Example Polytechnic');
  assert.equal(p.education[0].studyType, 'Diploma in Information Technology');
  assert.deepEqual(p.languages.map((l) => l.language), ['English', 'Spanish']);
  assert.deepEqual(notes, []);
  assert.deepEqual(validate(p), []);
});

test('resume without headings gives a clear note', () => {
  const r = parseResumeText('Alex Rivera\nI fix computers.');
  assert.ok(r.notes.some((n) => n.includes('No standard section headings')));
});

test('PDF-style text without bullet characters splits at sentence ends', () => {
  const r = parseResumeText([
    'Experience',
    'Helpdesk Engineer, End User Engineering   2025 – present',
    'Example MSP · contracted through Agency · remote',
    'Weekend and after-hours coverage, often as the only engineer',
    'on the queue.',
    'Closed 50 to 100 tickets a week.',
    'MSP Engineer   2024',
    'Other Co · Miami, FL · remote',
    'Supported 30 clients.',
  ]);
  const [a, b] = r.profile.work;
  assert.equal(a.position, 'Helpdesk Engineer, End User Engineering');
  assert.equal(a.name, 'Example MSP (contracted through Agency)');
  assert.equal(a.location, 'remote');
  assert.deepEqual(a.highlights, ['Weekend and after-hours coverage, often as the only engineer on the queue.', 'Closed 50 to 100 tickets a week.']);
  assert.equal(b.startDate, '2024');
  assert.equal(b.endDate, '2024');
  assert.equal(r.confidence['work.1.endDate'], undefined);
});

test('ZIP reader handles stored and deflated entries', async () => {
  const zip = readZip(makeZip({ 'a.txt': 'short', 'b.txt': 'x'.repeat(500) }));
  assert.equal(await readZipText(zip, 'a.txt'), 'short');
  assert.equal(await readZipText(zip, 'b.txt'), 'x'.repeat(500));
  assert.throws(() => readZip(new Uint8Array(30)), /Not a ZIP/);
});

test('DOCX: headings, list items, tabs and entities', async () => {
  const xml = `<w:document><w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Experience</w:t></w:r></w:p>
    <w:p><w:r><w:t>Analyst</w:t></w:r><w:r><w:tab/><w:t>Mar 2023 – Present</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">Fixed AT&amp;T issues</w:t></w:r></w:p>
  </w:body></w:document>`;
  assert.deepEqual(linesFromParagraphs(paragraphsFromXml(xml)), ['Experience', 'Analyst   Mar 2023 – Present', '• Fixed AT&T issues']);
  const lines = await docxToLines(makeZip({ 'word/document.xml': xml }));
  assert.equal(lines[2], '• Fixed AT&T issues');
});

test('CSV parser handles quotes, commas and newlines in fields', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","line1\nline2"\n"say ""hi""",z'), [['a', 'b'], ['x, y', 'line1\nline2'], ['say "hi"', 'z']]);
});

const LI = {
  'Profile.csv': 'First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location\nAlex,Rivera,,,,IT Support Analyst,"Support analyst, five years.",IT,,"Auckland, New Zealand"\n',
  'Positions.csv': 'Company Name,Title,Description,Location,Started On,Finished On\nExample Health,IT Support Analyst,"Client: Example Health.\n• Resolve 40 tickets a week.\n• Wrote 25 KB articles.",Remote,Mar 2023,\nContoso Retail,Service Desk Agent,Reset passwords by phone.,Wellington,Jan 2021,Feb 2023\n',
  'Skills.csv': 'Name\nIntune\nServiceNow\n',
  'Certifications.csv': 'Name,Url,Authority,Started On,Finished On,License Number\nMicrosoft 365 Fundamentals,https://learn.microsoft.com/x,Microsoft,May 2024,,ABC123\n',
  'Email Addresses.csv': 'Email Address,Confirmed,Primary,Updated On\nold@example.com,Yes,No,\nalex@example.com,Yes,Yes,\n',
};

test('LinkedIn export maps column by column', async () => {
  const { profile: p } = profileFromLinkedInCsv(LI);
  assert.equal(p.basics.name, 'Alex Rivera');
  assert.equal(p.basics.email, 'alex@example.com');
  assert.equal(p.work[0].startDate, '2023-03');
  assert.equal(p.work[0].endDate, undefined);
  assert.equal(p.work[0].summary, 'Client: Example Health.');
  assert.deepEqual(p.work[0].highlights, ['Resolve 40 tickets a week.', 'Wrote 25 KB articles.']);
  assert.deepEqual(p.work[1].highlights, ['Reset passwords by phone.']);
  assert.equal(p.certificates[0]['x-credentialId'], 'ABC123');
  assert.deepEqual(p.skills[0].keywords, ['Intune', 'ServiceNow']);
  const fromZip = await linkedInZipToProfile(makeZip(Object.fromEntries(Object.entries(LI).map(([k, v]) => [`Basic_LinkedInDataExport/${k}`, v]))));
  assert.equal(fromZip.profile.work.length, 2);
});

// pdf.js text items: { str, width, transform: [size, 0, 0, size, x, y] }
const item = (str, x, y, size = 10) => ({ str, width: str.length * size * 0.5, transform: [size, 0, 0, size, x, y] });

test('PDF lines: a wide gap becomes a column break on the same line', () => {
  const lines = itemsToLines([item('MSP Engineer', 50, 700), item('2025', 500, 700), item('Other Co', 50, 688)]);
  assert.deepEqual(lines, ['MSP Engineer   2025', 'Other Co']);
});

test('PDF lines: two independent columns are read one after the other', () => {
  const lines = itemsToLines([
    item('CERTIFICATIONS', 50, 500), item('EDUCATION', 320, 500),
    item('Cert A · 2025', 50, 488), item('Some School', 320, 488),
    item('Cert B · 2024', 50, 476), item('2007 – 2009', 320, 476),
    item('Cert C · 2023', 50, 464),
  ]);
  assert.deepEqual(lines, ['CERTIFICATIONS', 'Cert A · 2025', 'Cert B · 2024', 'Cert C · 2023', '', 'EDUCATION', 'Some School', '2007 – 2009']);
});

test('PDF lines: a label/value table stays row by row', () => {
  const lines = itemsToLines([
    item('Email', 50, 500), item('Mimecast, AppRiver, Proofpoint, Defender for Office 365', 160, 500),
    item('Tools', 50, 488), item('ServiceNow, Jira Service Management, Autotask PSA, Kaseya', 160, 488),
    item('People', 50, 476), item('Active listening, training, team leadership, calm with users', 160, 476),
  ]);
  assert.equal(lines[0], 'Email   Mimecast, AppRiver, Proofpoint, Defender for Office 365');
  assert.equal(lines.length, 3);
});

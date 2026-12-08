// LinkedIn finders and section renderers (ticket 03). Seams: the public FIELD_FINDERS table and
// render(profile, 'linkedin'). Labels come from docs/research/linkedin-fields.md and the other sites' forms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELD_FINDERS } from '../extension/lib/sites.js';
import { render } from '../extension/lib/renderers.js';

const sample = () => JSON.parse(readFileSync(new URL('../extension/data/sample-profile.json', import.meta.url), 'utf8'));
const field = (r, key) => r.fields.find((f) => f.key === key);
const keysMatching = (label) => Object.entries(FIELD_FINDERS)
  .filter(([, f]) => f.labels.some((re) => re.test(label))).map(([k]) => k);

// label -> the one finder key it must reach (null = deliberately unmatched).
// A finder sees a label, not a form, so labels shared by several forms ("Title", "Organization")
// reach one key; the filler knows which form is open.
const LABELS = {
  // fixture form and the other sites
  Headline: 'headline', 'Your title *': 'headline', 'Professional title': 'headline',
  About: 'about', Summary: 'about', 'Profile overview': 'about', 'Personal summary': 'about', 'Profile description*': 'about',
  'Job title*': 'title', 'Job title': 'title', Title: 'title', Position: 'title', Role: 'title',
  Company: 'company', 'Company name': 'company', 'Organization': 'company', 'Employer': 'company',
  Description: 'description', 'Description (recommended)': 'description',
  'Highlights, maximum 2,000 characters': 'description', Responsibilities: 'description',
  Location: 'location', City: 'location', 'Location type': 'locationType', 'Employment type': 'employmentType',
  // education
  School: 'school', Degree: 'degree', 'Field of study': 'fieldOfStudy',
  'Start date': 'startDate', 'End date': 'endDate',
  'Grade, maximum 80 characters': 'grade', 'Activities and societies, maximum 500 characters': 'activities',
  // certification
  'Name*': 'credentialName', 'Issuing organization': 'issuer', 'Issue date': 'issueDate',
  'Expiration date': 'expirationDate', 'Credential ID, maximum 80 characters': 'credentialId', 'Credential URL': 'credentialUrl',
  // project, contact, skills, languages
  'Project name': 'projectName', 'I am currently working on this project': 'current',
  'I am currently working in this role': 'current', 'I am currently volunteering in this role': 'current',
  Address: 'address', 'Website URL': 'website', 'Website type': 'websiteType',
  Skill: 'skill', Language: 'language', 'Proficiency level': 'proficiency',
  // section 11 forms
  'Course name': 'courseName', Number: 'courseNumber', Issuer: 'issuer', Score: 'score',
  'Publication/Publisher': 'publisher', 'Publication URL': 'publicationUrl', 'Publication date': 'publicationDate',
  Cause: 'cause',
  // search boxes are never a profile field
  'Search for a job title': null, Search: null,
};

test('every label reaches exactly one finder key', () => {
  for (const [label, want] of Object.entries(LABELS)) {
    const got = keysMatching(label);
    assert.deepEqual(got, want ? [want] : [], `"${label}" matched [${got}], wanted ${want ?? 'nothing'}`);
  }
});

const li = (p) => render(p, 'linkedin');
const controls = (r, prefix) => Object.fromEntries(r.fields.filter((f) => f.key.startsWith(prefix)).map((f) => [f.key.split(':').pop(), f.control]));

test('education: one entry with typeahead, date-pair and text controls', () => {
  const r = li(sample());
  const k = 'edu:Example Polytechnic:2018:';
  assert.deepEqual(controls(r, k), { school: 'typeahead', degree: 'typeahead', field: 'typeahead', start: 'date-pair', end: 'date-pair' });
  assert.equal(field(r, k + 'school').value, 'Example Polytechnic');
  assert.equal(field(r, k + 'degree').value, 'Diploma');
  assert.equal(field(r, k + 'field').value, 'Information Technology');
  assert.equal(field(r, k + 'start').value, '2018');
  assert.equal(field(r, k + 'end').value, '2020');
  assert.equal(field(r, k + 'school').fill, 'school');
  assert.equal(field(r, k + 'start').fill, 'startDate');
  assert.equal(field(r, 'education'), undefined, 'the one-line education field is gone');
});

test('education: grade and activities carry limits, over-limit warns and is not cut', () => {
  const p = sample();
  p.education[0].score = 'x'.repeat(81);
  p.education[0]['x-activities'] = 'Chess club';
  const r = li(p);
  const k = 'edu:Example Polytechnic:2018:';
  assert.equal(field(r, k + 'grade').control, 'text');
  assert.equal(field(r, k + 'grade').value.length, 81);
  assert.equal(field(r, k + 'grade').over, 1);
  assert.ok(r.warnings.some((w) => /Grade.*81 characters.*limit of 80/.test(w.reason)));
  assert.equal(field(r, k + 'activities').value, 'Chess club');
  assert.equal(field(r, k + 'activities').limit, 500);
});

test('certification: controls, ISO dates, optional expiry', () => {
  const p = sample();
  p.certificates[0]['x-credentialId'] = 'ABC123';
  p.certificates[0]['x-expires'] = '2026-05';
  const r = li(p);
  const k = 'cert:Microsoft 365 Certified: Fundamentals (MS-900):';
  assert.deepEqual(controls(r, k), { name: 'typeahead', issuer: 'typeahead', issued: 'date-pair', expires: 'date-pair', id: 'text', url: 'text' });
  assert.equal(field(r, k + 'issued').value, '2024-05');
  assert.equal(field(r, k + 'expires').value, '2026-05');
  assert.equal(field(r, k + 'url').fill, 'credentialUrl');
  assert.equal(field(r, k + 'id').limit, 80);
  const none = li(sample());
  assert.equal(field(none, k + 'expires'), undefined);
});

test('project: controls, ongoing checkbox only when there is no end date', () => {
  const p = sample();
  p.projects[0].startDate = '2024-03';
  const r = li(p);
  const k = 'project:Home lab:';
  assert.deepEqual(controls(r, k), { name: 'text', ongoing: 'checkbox', start: 'date-pair', description: 'text' });
  assert.equal(field(r, k + 'ongoing').value, 'true');
  assert.equal(field(r, k + 'ongoing').fill, 'current');
  p.projects[0].endDate = '2024-09';
  const done = li(p);
  assert.equal(field(done, k + 'ongoing'), undefined);
  assert.equal(field(done, k + 'end').value, '2024-09');
});

test('rich-text boxes carry the rich control', () => {
  const r = li(sample());
  assert.equal(field(r, 'headline').control, 'rich');
  assert.equal(field(r, 'about').control, 'rich');
  const desc = r.fields.filter((f) => f.key.endsWith(':description') && f.key.startsWith('work:'));
  assert.ok(desc.length > 0 && desc.every((f) => f.control === 'rich'));
});

test('languages: fluency maps onto the five LinkedIn levels', () => {
  const p = sample();
  p.languages = [
    { language: 'English', fluency: 'Native or Bilingual' },
    { language: 'Tagalog', fluency: 'Full professional' },
    { language: 'Spanish', fluency: 'elementary' },
  ];
  const r = li(p);
  assert.deepEqual(controls(r, 'lang:English:'), { language: 'typeahead', proficiency: 'select' });
  assert.equal(field(r, 'lang:English:proficiency').value, 'Native or bilingual');
  assert.equal(field(r, 'lang:Tagalog:proficiency').value, 'Full professional');
  assert.equal(field(r, 'lang:Spanish:proficiency').value, 'Elementary');
  assert.equal(field(r, 'lang:English:language').fill, 'language');
  assert.equal(field(r, 'lang:English:proficiency').fill, 'proficiency');
  assert.equal(field(r, 'languages'), undefined);
  assert.equal(r.warnings.filter((w) => /Proficiency|proficiency/.test(w.reason)).length, 0);
});

test('languages: an ambiguous level warns, asks the user and is not guessed', () => {
  const p = sample();
  p.languages = [{ language: 'Cebuano', fluency: 'Fluent' }];
  const r = li(p);
  assert.equal(field(r, 'lang:Cebuano:proficiency'), undefined);
  assert.equal(field(r, 'lang:Cebuano:language').value, 'Cebuano');
  assert.ok(r.missing.some((w) => w.required && /Cebuano.*"Fluent".*(choose|pick)/i.test(w.reason) && /Elementary/.test(w.reason)));
});

test('skills: one typeahead entry per skill, within the item limit', () => {
  const r = li(sample());
  const s = field(r, 'skills');
  assert.equal(s.control, 'typeahead');
  assert.equal(s.fill, 'skill');
  assert.ok(s.value.split('\n').length > 1);
});

test('section 11 forms render only when the profile has the data', () => {
  assert.equal(li(sample()).fields.filter((f) => /^(award|course|pub|test|volunteer):/.test(f.key)).length, 0);
  const p = sample();
  p.awards = [{ title: 'Employee of the Year', awarder: 'Example Co', date: '2023-12', summary: 'For support work.' }];
  p['x-courses'] = [{ name: 'Linux Basics', number: 'LX-101' }];
  p.publications = [{ name: 'Backups at home', publisher: 'Example Journal', releaseDate: '2024-02', url: 'https://example.com/p', summary: 'A short paper.' }];
  p['x-testScores'] = [{ name: 'TOEIC', score: '950', date: '2022-06', description: 'Listening and reading.' }];
  p.volunteer = [{ organization: 'Food Bank', position: 'Packer', startDate: '2021-01', summary: 'Weekend packing.' }];
  const r = li(p);
  assert.deepEqual(controls(r, 'award:Employee of the Year:'), { title: 'text', issuer: 'text', date: 'date-pair', description: 'text' });
  assert.equal(field(r, 'award:Employee of the Year:date').value, '2023-12');
  assert.deepEqual(controls(r, 'course:Linux Basics:'), { name: 'text', number: 'text' });
  assert.equal(field(r, 'course:Linux Basics:number').fill, 'courseNumber');
  assert.deepEqual(controls(r, 'pub:Backups at home:'), { title: 'text', publisher: 'text', date: 'text', url: 'text', description: 'text' });
  assert.equal(field(r, 'pub:Backups at home:date').fill, 'publicationDate');
  assert.deepEqual(controls(r, 'test:TOEIC:'), { title: 'text', score: 'text', date: 'date-pair', description: 'text' });
  assert.equal(field(r, 'test:TOEIC:score').limit, 20);
  assert.deepEqual(controls(r, 'volunteer:Food Bank:'), { org: 'text', role: 'text', ongoing: 'checkbox', start: 'date-pair', description: 'text' });
  assert.equal(field(r, 'volunteer:Food Bank:ongoing').value, 'true');
});

test('section 11 over-limit values warn and are not cut', () => {
  const p = sample();
  p['x-testScores'] = [{ name: 'TOEIC', score: '9'.repeat(21) }];
  p.awards = [{ title: 'T'.repeat(256) }];
  const r = li(p);
  assert.equal(field(r, 'test:TOEIC:score').value.length, 21);
  assert.equal(field(r, 'test:TOEIC:score').over, 1);
  assert.ok(r.warnings.some((w) => /Score.*21 characters.*limit of 20/.test(w.reason)));
  assert.equal(field(r, 'award:' + 'T'.repeat(256) + ':title').value.length, 256);
  assert.ok(r.warnings.some((w) => /Title.*256 characters.*limit of 255/.test(w.reason)));
});

test('never renders Notify network, contributors, Duolingo or end-position prompts', () => {
  const p = sample();
  p.awards = [{ title: 'A' }];
  p.volunteer = [{ organization: 'O', position: 'R' }];
  const text = JSON.stringify(li(p).fields.map((f) => [f.key, f.label, f.fill])).toLowerCase();
  for (const bad of ['notify', 'contributor', 'duolingo', 'end current position', 'as of now']) {
    assert.ok(!text.includes(bad), bad);
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from '../tools/mini-dom.mjs';
import { jobFor } from '../extension/lib/site-notes.js';
import { siteForUrl, SITE_IDS } from '../extension/lib/sites.js';
import '../extension/lib/job-read.js';

const J = globalThis.ResumechoJob;
const fixture = (n) => parseHTML(readFileSync(new URL(`./job-fixtures/${n}.html`, import.meta.url), 'utf8'));
const src = (p) => readFileSync(new URL(`../extension/${p}`, import.meta.url), 'utf8');

const CASES = [
  ['linkedin', 'https://www.linkedin.com/jobs/view/123456/', 'Senior Support Engineer', 'Example Co', /Help customers\./],
  ['indeed', 'https://www.indeed.com/viewjob?jk=abc', 'Data Analyst', 'Sample Analytics', /Build reports\./],
  ['upwork', 'https://www.upwork.com/jobs/Website-Copywriter_~0123456789/', 'Website Copywriter', '', /Write landing pages\./],
  ['seek', 'https://www.seek.com.au/job/81234567', 'Customer Service Officer', 'Sample Retail Pty', /Answer calls\./],
  ['jobstreet', 'https://ph.jobstreet.com/job/81234567', 'Customer Service Officer', 'Sample Retail Pty', /Full time\./],
  ['jobsdb', 'https://th.jobsdb.com/job/81234567', 'Customer Service Officer', 'Sample Retail Pty', /Full time\./],
];

for (const [name, url, title, company, ad] of CASES) {
  test(`${name}: reads title, company and ad text from the page`, () => {
    const job = jobFor(siteForUrl(url).id) || jobFor(name);
    assert.ok(job, 'job data');
    const doc = fixture(name);
    assert.equal(J.isJobPage(job, url, doc), true);
    const r = J.read(job, `${url}#x`, doc);
    assert.equal(r.title, title);
    assert.equal(r.company, company);
    assert.match(r.adText, ad);
    assert.equal(r.url, url);
  });
}

test('not a job page: wrong URL, or no title on the page', () => {
  const job = jobFor('linkedin');
  assert.equal(J.isJobPage(job, 'https://www.linkedin.com/in/someone/', fixture('linkedin')), false);
  assert.equal(J.isJobPage(job, 'https://www.linkedin.com/jobs/view/1/', parseHTML('<p>nothing</p>')), false);
  assert.equal(J.isJobPage(null, 'https://x.test/', fixture('seek')), false);
});

test('every supported site has job data; OnlineJobs.ph is paste only and has no selectors', () => {
  for (const id of SITE_IDS) assert.ok(jobFor(id), id);
  const o = jobFor('onlinejobs');
  assert.equal(o.paste, true);
  assert.equal(o.title, undefined);
  assert.equal(J.isJobPage(o, 'https://www.onlinejobs.ph/jobseekers/job/Virtual-Assistant-123', fixture('onlinejobs')), true);
  assert.equal(J.isJobPage(o, 'https://www.onlinejobs.ph/jobseekers/info', fixture('onlinejobs')), false);
});

test('the save code only reads the page and never acts on the site', () => {
  const inline = src('inline.js');
  const at = inline.indexOf('__resumechoSave');
  assert.ok(at > 0, 'save button code present in inline.js');
  const parts = { 'lib/job-read.js': src('lib/job-read.js'), 'inline.js (save part)': inline.slice(at) };
  for (const [f, text] of Object.entries(parts)) {
    const code = text.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\.submit\(|requestSubmit|innerHTML|insertAdjacentHTML|\.click\(|dispatchEvent/, f);
  }
  assert.match(inline.slice(at), /attachShadow\(\{ mode: 'closed' \}\)/);
  assert.match(inline.slice(at), /resumecho:save-job/);
});

test('plain scripts and registration: job-read.js has no module syntax and loads before inline.js', () => {
  assert.doesNotMatch(src('lib/job-read.js').replace(/\/\/.*$/gm, ''), /^\s*(import|export)\s/m);
  assert.match(src('lib/site-access.js'), /'lib\/fill-core\.js', 'lib\/job-read\.js', 'lib\/interrupts\.js', 'lib\/auto-page\.js', 'inline\.js'/);
});

test('background saves through applications.js, from the sender tab only', () => {
  const bg = src('background.js');
  assert.match(bg, /resumecho:job-config/);
  assert.match(bg, /resumecho:save-job/);
  assert.match(bg, /applySave/);
  assert.match(src('lib/save-job.js'), /addApplication/);
  assert.match(bg, /sender\.tab\?\.url/);
});

import { emptyState } from '../extension/lib/applications.js';
import { applySave, jobConfigFor } from '../extension/lib/save-job.js';

test('saving: a record from the tab address, saved status, no duplicates, nothing empty', () => {
  const url = 'https://www.seek.com.au/job/81234567?type=standard#top';
  const r = applySave(emptyState(), { title: ' Officer ', company: 'Co', adText: 'Ad text', site: 'evil', url: 'https://evil.test/' }, url, 1000);
  assert.equal(r.ok, true);
  assert.equal(r.item.title, 'Officer');
  assert.equal(r.item.status, 'saved');
  assert.equal(r.item.site, 'seek');
  assert.equal(r.item.url, 'https://www.seek.com.au/job/81234567?type=standard');
  assert.equal(r.item.adText, 'Ad text');
  const again = applySave(r.state, { title: 'Officer' }, url, 2000);
  assert.equal(again.duplicate, true);
  assert.equal(again.state.items.length, 1);
  assert.equal(applySave(emptyState(), { title: '', company: '' }, url).ok, false);
  assert.equal(applySave(emptyState(), { title: 'X' }, 'https://example.com/').ok, false);
});

test('job config is sent for known sites only', () => {
  assert.equal(jobConfigFor('https://ph.jobstreet.com/job/1').ok, true);
  assert.equal(jobConfigFor('https://example.com/').ok, false);
  assert.equal(jobConfigFor(undefined).ok, false);
});

test('side panels: Upwork and SEEK/Jobstreet read the open job and its own link', () => {
  const up = parseHTML('<div data-test="job-tile"><h3 data-test="job-title">Other tile job</h3></div>'
    + '<a data-test="job-details-viewer-open-in-new-window" href="/jobs/~0999?x=1">Open</a>'
    + '<div data-test="job-details-viewer"><h3 data-test="job-title">Panel Job</h3><div data-test="job-description-content">Panel ad text.</div></div>');
  const uj = jobFor('upwork');
  const upUrl = 'https://www.upwork.com/nx/s/find-work/?job-details-viewer=abc';
  assert.equal(J.isJobPage(uj, upUrl, up), true);
  const r = J.read(uj, upUrl, up);
  assert.equal(r.title, 'Panel Job');
  assert.equal(r.adText, 'Panel ad text.');
  assert.equal(r.link, 'https://www.upwork.com/jobs/~0999?x=1');
  assert.equal(J.isJobPage(uj, 'https://www.upwork.com/nx/s/find-work/', up), false);

  const sk = parseHTML('<h1 data-automation="job-detail-title"><a href="/job/96211549">Panel Officer</a></h1>');
  const sj = jobFor('jobstreet');
  assert.equal(J.isJobPage(sj, 'https://ph.jobstreet.com/', sk), true);
  assert.equal(J.read(sj, 'https://ph.jobstreet.com/', sk).link, 'https://ph.jobstreet.com/job/96211549');

  // the saved address is the job's own link when it is on the same site, never another site
  const home = 'https://ph.jobstreet.com/';
  const a = applySave(emptyState(), { title: 'Panel Officer', link: 'https://ph.jobstreet.com/job/96211549' }, home, 1);
  assert.equal(a.item.url, 'https://ph.jobstreet.com/job/96211549');
  const b = applySave(emptyState(), { title: 'X', link: 'https://evil.test/job/1' }, home, 1);
  assert.equal(b.item.url, home);
});

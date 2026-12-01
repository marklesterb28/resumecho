import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prefillFromAd } from '../extension/lib/ad-prefill.js';

test('plain ad: first line is the title, "Company:" label gives the company', () => {
  const r = prefillFromAd('Senior IT Support Engineer\nCompany: Northwind Traders\nLocation: Remote\n\nResponsibilities:\n- Fix things');
  assert.equal(r.title, 'Senior IT Support Engineer');
  assert.equal(r.company, 'Northwind Traders');
});

test('labels like "Job title:" are stripped', () => {
  assert.equal(prefillFromAd('Job Title: Help Desk Lead\nEmployer: Contoso').title, 'Help Desk Lead');
  assert.equal(prefillFromAd('Job Title: Help Desk Lead\nEmployer: Contoso').company, 'Contoso');
});

test('"Title at Company" on the first line splits both', () => {
  const r = prefillFromAd('Systems Administrator at Fabrikam Ltd\nWe are hiring.');
  assert.equal(r.title, 'Systems Administrator');
  assert.equal(r.company, 'Fabrikam Ltd');
});

test('LinkedIn-style second line "Company · Location" gives the company', () => {
  const r = prefillFromAd('Network Engineer\nAdventure Works · Manila, Philippines (Remote)\n\nAbout the job\nStuff');
  assert.equal(r.company, 'Adventure Works');
});

test('site comes from a URL in the text, else from a site name, else empty', () => {
  assert.equal(prefillFromAd('Dev\nCompany: X\nhttps://www.linkedin.com/jobs/view/123').url, 'https://www.linkedin.com/jobs/view/123');
  assert.equal(prefillFromAd('Dev\nhttps://www.linkedin.com/jobs/view/123').site, 'LinkedIn');
  assert.equal(prefillFromAd('Dev\nPosted on OnlineJobs.ph yesterday').site, 'OnlineJobs.ph');
  assert.equal(prefillFromAd('Dev\nNo hints here').site, '');
});

test('empty or blank text gives empty fields, never throws', () => {
  assert.deepEqual(prefillFromAd(''), { title: '', company: '', site: '', url: '' });
  assert.deepEqual(prefillFromAd(null), { title: '', company: '', site: '', url: '' });
});

test('a very long first line is not used as a title', () => {
  assert.equal(prefillFromAd('x'.repeat(200)).title, '');
});

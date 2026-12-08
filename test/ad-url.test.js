import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bareUrl, adTextFromHtml } from '../extension/lib/ad-url.js';

test('bareUrl: only a lone http(s) link counts', () => {
  assert.equal(bareUrl(' https://example.com/jobs/1?x=2 ').hostname, 'example.com');
  assert.equal(bareUrl('http://a.test/x').protocol, 'http:');
  for (const t of ['', 'hello', 'see https://a.test/x', 'ftp://a.test/x', 'javascript:alert(1)', 'a.test/x', null]) assert.equal(bareUrl(t), null);
});

test('adTextFromHtml: drops scripts and tags, keeps line breaks and entities', () => {
  const t = adTextFromHtml('<head><title>x</title></head><script>var a=1</script><h1>Dev &amp; Ops</h1><p>Needs&nbsp;Python</p><ul><li>SQL</li><li>Git</li></ul>');
  assert.equal(t, 'Dev & Ops\nNeeds Python\nSQL\nGit');
});

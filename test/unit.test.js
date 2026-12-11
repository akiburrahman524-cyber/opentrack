import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackedHtml, classifyOpen, describeClient } from '../src/track.js';

test('rewrites http links and appends pixel', () => {
  const html = '<p>Hi <a href="https://example.com/a?b=1">one</a> and <a href="mailto:x@y.z">mail</a></p>';
  const out = buildTrackedHtml(html, 'eml_test', 'https://t.example');
  assert.equal(out.links.length, 1);
  assert.equal(out.links[0].target, 'https://example.com/a?b=1');
  assert.match(out.html, /href="https:\/\/t\.example\/c\/eml_test\/lnk_eml_test_1"/);
  assert.match(out.html, /mailto:x@y\.z/);
  assert.match(out.html, /<img src="https:\/\/t\.example\/p\/eml_test\.gif"/);
});

test('leaves our own links alone', () => {
  const html = '<a href="https://t.example/o/eml_1?t=x">opt out</a>';
  const out = buildTrackedHtml(html, 'eml_1', 'https://t.example');
  assert.equal(out.links.length, 0);
});

test('handles single quotes and unquoted hrefs', () => {
  const html = "<a href='https://a.example'>a</a><a href=https://b.example>b</a>";
  const out = buildTrackedHtml(html, 'eml_2', 'https://t.example');
  assert.equal(out.links.length, 2);
});

test('classifies gmail proxy as low confidence', () => {
  const c = classifyOpen({ ua: 'Mozilla/5.0 (compatible; GoogleImageProxy)', ipHash: 'abc', priorEvents: [] });
  assert.equal(c.confidence, 'low');
  assert.equal(c.client, 'Gmail proxy');
});

test('repeat open within seconds is low confidence', () => {
  const c = classifyOpen({ ua: 'Mozilla/5.0 Chrome/120', ipHash: 'abc', priorEvents: [{ kind: 'open', ts: Date.now() - 1000, ip_hash: 'abc' }] });
  assert.equal(c.confidence, 'low');
});

test('describes client', () => {
  assert.equal(describeClient('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'iPhone Mail');
  assert.equal(describeClient(''), 'Unknown client');
});

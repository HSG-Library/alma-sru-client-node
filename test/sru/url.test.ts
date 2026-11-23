import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExplainUrl, buildSearchUrl, SruQuery } from '../../src/index.ts';
import { captureWarnings } from '../helpers/logger.ts';

const BASE = 'https://example.org/view/sru/INST';

test('buildSearchUrl: defaults and parameter order', () => {
  assert.equal(
    buildSearchUrl(BASE, 'alma.title all "x"'),
    `${BASE}?version=1.2&operation=searchRetrieve&query=alma.title%2520all%2520%2522x%2522&startRecord=1&maximumRecords=50&recordSchema=marcxml`,
  );
});

test('buildSearchUrl: the query is encoded twice, everything else once', () => {
  const url = buildSearchUrl(BASE, new SruQuery('a b%c+d Führung'), { recordSchema: 'dc' });
  assert.match(url, /query=a%2520b%2525c%252Bd%2520F%25C3%25BChrung&/);
  assert.match(url, /recordSchema=dc$/);
  // Alma decodes twice: the original CQL comes back
  const wire = /query=([^&]*)/.exec(url)?.[1] ?? '';
  assert.equal(decodeURIComponent(decodeURIComponent(wire)), 'a b%c+d Führung');
});

test('buildSearchUrl: maximumRecords is clamped to 0..50 with a warning, 0 is allowed', () => {
  const { result, warnings } = captureWarnings(() => [
    buildSearchUrl(BASE, 'x', { maximumRecords: 0 }),
    buildSearchUrl(BASE, 'x', { maximumRecords: 500 }),
    buildSearchUrl(BASE, 'x', { maximumRecords: -3 }),
  ]);
  assert.match(result[0] ?? '', /maximumRecords=0&/);
  assert.match(result[1] ?? '', /maximumRecords=50&/);
  assert.match(result[2] ?? '', /maximumRecords=0&/);
  assert.equal(warnings.length, 2);
});

test('buildSearchUrl: invalid startRecord / maximumRecords throw', () => {
  assert.throws(() => buildSearchUrl(BASE, 'x', { startRecord: 0 }), RangeError);
  assert.throws(() => buildSearchUrl(BASE, 'x', { startRecord: 1.5 }), RangeError);
  assert.throws(() => buildSearchUrl(BASE, 'x', { maximumRecords: Number.NaN }), RangeError);
});

test('buildSearchUrl: base that already has a query string', () => {
  assert.match(buildSearchUrl(`${BASE}?foo=bar`, 'x'), /\?foo=bar&version=1\.2&/);
});

test('buildExplainUrl', () => {
  assert.equal(buildExplainUrl(BASE), `${BASE}?version=1.2&operation=explain`);
});

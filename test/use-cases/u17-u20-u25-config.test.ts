import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { Idx } from '../../src/generated/idx.ts';
import { main } from '../../src/generator/run.ts';
import { customIndex, SruClientBuilder, SruQueryBuilder, silentLogger } from '../../src/index.ts';
import { almaLike, fakeFetch, pagesOf, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { tempDir } from '../helpers/tmp.ts';
import { testClient } from '../helpers/use-case.ts';

const PAGING_LIMIT = readFixture('use-cases/paging-limit.xml');
const IZ = 'https://slsp-hsg.alma.exlibrisgroup.com/view/sru/41SLSP_HSG';
const NZ = 'https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK';

// U17: different base URLs for IZ and NZ with an index list generated from HSG; custom indexes for other sets.
test('U17: the same query and the same Idx work against IZ and NZ; customIndex covers other institutions', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const query = SruQueryBuilder.create(Idx.mmsId.equalTo('991000000000000101')).build();
  await testClient(f.fetch, IZ).query(query).getSingleRecord();
  await testClient(f.fetch, NZ).query(query).getSingleRecord();
  assert.equal(new URL(f.calls[0] ?? '').host, 'slsp-hsg.alma.exlibrisgroup.com');
  assert.equal(new URL(f.calls[0] ?? '').pathname, '/view/sru/41SLSP_HSG');
  assert.equal(new URL(f.calls[1] ?? '').host, 'eu03.alma.exlibrisgroup.com');
  assert.equal(new URL(f.calls[1] ?? '').pathname, '/view/sru/41SLSP_NETWORK');

  const other = customIndex('alma', 'some_future_index');
  assert.equal(SruQueryBuilder.create(other.containsWords('x')).build().cql, 'alma.some_future_index all "x"');
});

test('U17: all indexes used by C1 exist in the generated list', () => {
  for (const key of [
    'creator',
    'localField_990',
    'mainPubDate',
    'mmsId',
    'mmsMaterialType',
    'otherSystemNumber',
    'otherSystemNumberActive_035',
    'subjects',
    'title',
  ] as const) {
    assert.ok(Idx[key], key);
  }
});

// U18: log/inspect the built query (C1 example: `sruQuery.string()`).
test('U18: query.cql and toString() give the readable CQL (BasicQueryWithXMLResult)', () => {
  const query = SruQueryBuilder.create(Idx.mainPubDate.lessThan('1800'))
    .and(Idx.mainPubDate.greaterThan('1790'))
    .and(Idx.mmsMaterialType.equalTo('BK'))
    .build();
  const expected = 'alma.main_pub_date < "1800" AND alma.main_pub_date > "1790" AND alma.mms_material_type == "BK"';
  assert.equal(query.cql, expected);
  assert.equal(`${query}`, expected);
});

// U19: fetch one page with a custom size (C1 example: `maximumRecords(45).getRecords()`).
test('U19: maximumRecords(45).getRecords() makes exactly one request with 45 records', async () => {
  const f = fakeFetch(almaLike(122, PAGING_LIMIT));
  const records = await testClient(f.fetch, IZ)
    .query(SruQueryBuilder.create(Idx.title.containsWords('tree')).build())
    .maximumRecords(45)
    .getRecords();
  assert.equal(records.length, 45);
  assert.deepEqual(pagesOf(f.calls), [[1, 45]]);
});

// U20: generate the index list for an institution in a consumer project (C1 RunGenerator).
test('U20: generator CLI writes a file that imports from the given specifier', async (t) => {
  const dir = await tempDir(t);
  const out = join(dir, 'src', 'idx.ts');
  const explain = new URL('../fixtures/explain/hsg-explain.xml', import.meta.url).pathname;
  const code = await main(['--from', explain, '--out', out, '--import-from', 'alma-sru-client'], {
    out: () => {},
    err: () => {},
  });
  assert.equal(code, 0);
  const source = await readFile(out, 'utf8');
  assert.match(source, /import \{ defineIndex \} from 'alma-sru-client';/);
  assert.match(source, /export const mmsId = defineIndex\(/);
});

// U25: cancel in-flight requests (script shutdown, timeouts).
test('U25: an abort signal cancels a running getAllRecords and a pending single call', async () => {
  const controller = new AbortController();
  const inner = almaLike(500, PAGING_LIMIT);
  const f = fakeFetch((url, call) => {
    if (call === 2) {
      return new Promise<Response>(() => {}); // never answers
    }
    return inner(url, call);
  });
  const client = testClient(f.fetch);
  const seen: string[] = [];
  const run = (async () => {
    for await (const r of client.query('alma.title all "x"').getAllRecords({ signal: controller.signal })) {
      seen.push(r.getControlField('001')?.text ?? '');
    }
  })();
  setTimeout(() => controller.abort(new Error('shutdown')), 20);
  await assert.rejects(run, /shutdown/);
  assert.equal(seen.length, 50);
  assert.equal(f.calls.length, 2);

  const already = AbortSignal.abort(new Error('already'));
  await assert.rejects(client.query('alma.title all "x"').getSingleRecord({ signal: already }), /already/);
});

test('U25: a request timeout surfaces as TimeoutError', async () => {
  const f = fakeFetch(() => new Promise<Response>(() => {}));
  const client = SruClientBuilder.create(IZ, { fetch: f.fetch, logger: silentLogger, retries: 0, timeoutMs: 10 });
  await assert.rejects(client.query('alma.title all "x"').getNumberOfRecords(), { name: 'TimeoutError' });
});

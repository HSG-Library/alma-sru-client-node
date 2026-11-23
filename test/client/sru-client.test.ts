import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SruClientBuilder,
  SruDiagnosticError,
  SruHttpError,
  SruPagingLimitError,
  SruQuery,
  silentLogger,
} from '../../src/index.ts';
import { almaLike, cqlOf, fakeFetch, pagesOf, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';

const BASE = 'http://localhost:9999/sru';
const options = (f: { fetch: ReturnType<typeof fakeFetch>['fetch'] }) => ({
  fetch: f.fetch,
  logger: silentLogger,
  retryDelayMs: 1,
});
const PAGING_LIMIT_XML = readFixture('use-cases/paging-limit.xml');
const fakeQuery = new SruQuery('nothing');

// --- ported from SruClientTest.java ---

test('getSingleRecord from a single response (maximumRecords=1)', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const record = await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getSingleRecord();
  assert.equal(new URL(f.calls[0] ?? '').searchParams.get('maximumRecords'), '1');
  assert.equal(record?.findSubFields('264', 'b')[0]?.text, 'Schutzorganisation der privaten Aktiengesellschaften');
});

test('getRecords: startRecord=1, maximumRecords=12, 001 of the 5th record', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-12.xml')));
  const records = await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).maximumRecords(12).getRecords();
  assert.deepEqual(pagesOf(f.calls), [[1, 12]]);
  assert.equal(records.length, 12);
  assert.equal(records[4]?.getControlField('001')?.text, '991008097069705501');
});

test('getAllRecords pages through 122 records without an extra request after the last page', async () => {
  const pages: Record<string, string> = {
    '1': 'records-1-to-50-of-122.xml',
    '51': 'records-51-to-100-of-122.xml',
    '101': 'records-101-to-122-of-122.xml',
    '151': 'records-151-to-end-of-122.xml',
  };
  const f = fakeFetch((url) =>
    xmlResponse(readFixture(`sru-responses/${pages[url.searchParams.get('startRecord') ?? ''] ?? 'missing'}`)),
  );
  const records = [];
  for await (const record of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
    records.push(record);
  }
  assert.equal(records.length, 122);
  assert.deepEqual(pagesOf(f.calls), [
    [1, 50],
    [51, 50],
    [101, 50],
  ]);
});

test('HTTP error: getAllRecords throws instead of returning an empty stream (was: Java truncated silently)', async () => {
  const f = fakeFetch(() => new Response('', { status: 404 }));
  const iterate = async () => {
    for await (const _ of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
      // nothing
    }
  };
  await assert.rejects(iterate(), SruHttpError);
});

// --- new ---

test('getRecords honors startRecord / recordSchema and encodes the query twice on the wire', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const cql = 'alma.title all "100%"';
  const client = SruClientBuilder.create(BASE, options(f))
    .query(new SruQuery(cql))
    .startRecord(7)
    .recordSchema('marcxml');
  await client.getRecords();
  const url = f.calls[0] ?? '';
  assert.match(url, /query=alma\.title%2520all%2520%2522100%2525%2522&/);
  assert.equal(cqlOf(url), cql);
  assert.equal(new URL(url).searchParams.get('startRecord'), '7');
  assert.equal(client.getSruUrl().href, url);
});

test('a plain string is accepted as query', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  await SruClientBuilder.create(BASE, options(f)).query('x').getRecords();
  assert.equal(cqlOf(f.calls[0] ?? ''), 'x');
});

test('maximumRecords is clamped to 50 with a warning on the client logger', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const logged: string[] = [];
  const logger = { debug() {}, info() {}, error() {}, warn: (m: string) => logged.push(m) };
  await SruClientBuilder.create(BASE, { fetch: f.fetch, logger }).query('x').maximumRecords(99).getRecords();
  assert.equal(logged.filter((m) => m.includes('maximumRecords')).length, 1);
  assert.deepEqual(pagesOf(f.calls), [[1, 50]]);
});

test('getNumberOfRecords uses maximumRecords=0 and reads the count-only fixture', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('use-cases/count-only.xml')));
  const count = await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getNumberOfRecords();
  assert.equal(count, 706);
  assert.deepEqual(pagesOf(f.calls), [[1, 0]]);
});

test('getSingleRecord of an empty result is undefined', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-151-to-end-of-122.xml')));
  assert.equal(await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getSingleRecord(), undefined);
});

test('diagnostics (HTTP 200) throw SruDiagnosticError with the diagnostics and URL', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('use-cases/diagnostics.xml')));
  const client = SruClientBuilder.create(BASE, options(f)).query(fakeQuery);
  await assert.rejects(
    client.getRecords(),
    (error) =>
      error instanceof SruDiagnosticError && error.diagnostics[0]?.uri === '200801' && error.url === f.calls[0],
  );
  await assert.rejects(client.getNumberOfRecords(), SruDiagnosticError);
});

test('diagnostic 200835 from getRecords is mapped to SruPagingLimitError', async () => {
  const f = fakeFetch(() => xmlResponse(PAGING_LIMIT_XML));
  await assert.rejects(
    SruClientBuilder.create(BASE, options(f)).query(fakeQuery).startRecord(9990).getRecords(),
    (error) => error instanceof SruPagingLimitError && error.limit === 10_000,
  );
});

test('getXmlResponse returns the raw XML', async () => {
  const xml = readFixture('sru-responses/records-1.xml');
  const f = fakeFetch(() => xmlResponse(xml));
  assert.equal(await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getXmlResponse(), xml);
});

test('retries a 503 once and succeeds', async () => {
  const f = fakeFetch((_, call) =>
    call === 1 ? new Response('', { status: 503 }) : xmlResponse(readFixture('sru-responses/records-1.xml')),
  );
  const records = await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getRecords();
  assert.equal(records.length, 1);
  assert.equal(f.calls.length, 2);
});

test('retries: 0 turns retrying off', async () => {
  const f = fakeFetch(() => new Response('', { status: 503 }));
  await assert.rejects(
    SruClientBuilder.create(BASE, { ...options(f), retries: 0 })
      .query(fakeQuery)
      .getRecords(),
    SruHttpError,
  );
  assert.equal(f.calls.length, 1);
});

test('abort: a signal on a call cancels the request; a client-level signal cancels all calls', async () => {
  const hang = fakeFetch(() => new Promise<Response>(() => {}));
  const controller = new AbortController();
  const promise = SruClientBuilder.create(BASE, options(hang))
    .query(fakeQuery)
    .getRecords({ signal: controller.signal });
  controller.abort(new Error('cancelled'));
  await assert.rejects(promise, /cancelled/);

  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const client = SruClientBuilder.create(BASE, {
    ...options(f),
    signal: AbortSignal.abort(new Error('shutdown')),
  }).query(fakeQuery);
  await assert.rejects(client.getRecords(), /shutdown/);
  assert.equal(f.calls.length, 0);
});

test('explain returns the raw XML and uses operation=explain', async () => {
  const xml = readFixture('explain/hsg-explain.xml');
  const f = fakeFetch(() => xmlResponse(xml));
  assert.equal(await SruClientBuilder.create(BASE, options(f)).explain(), xml);
  assert.equal(f.calls[0], `${BASE}?version=1.2&operation=explain`);
});

// --- paging ---

test('getAllPages: progress values and lazy fetching', async () => {
  const f = fakeFetch(almaLike(122, PAGING_LIMIT_XML));
  const progress: [number, number][] = [];
  const iterator = SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllPages();
  const first = await iterator.next();
  assert.equal(f.calls.length, 1, 'only the first page is fetched until the next one is requested');
  assert.equal(first.value?.startRecord, 1);
  for await (const page of iterator) {
    progress.push([page.startRecord + page.records.length - 1, page.numberOfRecords]);
  }
  assert.deepEqual(progress, [
    [100, 122],
    [122, 122],
  ]);
});

test('getAllRecords starts at startRecord', async () => {
  const f = fakeFetch(almaLike(120, PAGING_LIMIT_XML));
  const ids: string[] = [];
  for await (const r of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).startRecord(101).getAllRecords()) {
    ids.push(r.getControlField('001')?.text ?? '');
  }
  assert.equal(ids.length, 20);
  assert.deepEqual(pagesOf(f.calls), [[101, 50]]);
});

test('getAllRecords of an empty result set yields nothing after one request', async () => {
  const f = fakeFetch(almaLike(0, PAGING_LIMIT_XML));
  const records = [];
  for await (const r of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
    records.push(r);
  }
  assert.equal(records.length, 0);
  assert.equal(f.calls.length, 1);
});

test('getAllRecords stops after exactly numberOfRecords (multiple of 50, no extra request)', async () => {
  const f = fakeFetch(almaLike(100, PAGING_LIMIT_XML));
  let n = 0;
  for await (const _ of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
    n++;
  }
  assert.equal(n, 100);
  assert.equal(f.calls.length, 2);
});

test('paging cap: more than 10000 hits throw before anything is yielded', async () => {
  const f = fakeFetch(almaLike(12_345, PAGING_LIMIT_XML));
  const seen: unknown[] = [];
  const iterate = async () => {
    for await (const r of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
      seen.push(r);
    }
  };
  await assert.rejects(
    iterate(),
    (error) => error instanceof SruPagingLimitError && error.limit === 10_000 && error.numberOfRecords === 12_345,
  );
  assert.equal(seen.length, 0);
  assert.equal(f.calls.length, 1);
});

test('paging cap: also when starting at 5001 (the iterator would run past position 10000)', async () => {
  const f = fakeFetch(almaLike(12_345, PAGING_LIMIT_XML));
  await assert.rejects(
    (async () => {
      for await (const _ of SruClientBuilder.create(BASE, options(f))
        .query(fakeQuery)
        .startRecord(5001)
        .getAllRecords()) {
        // nothing
      }
    })(),
    SruPagingLimitError,
  );
});

test('paging cap: exactly 10000 hits are fine; the last page is clamped to the cap (boundary)', async () => {
  const f = fakeFetch(almaLike(10_000, PAGING_LIMIT_XML));
  let n = 0;
  for await (const _ of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getAllRecords()) {
    n++;
  }
  assert.equal(n, 10_000);
  assert.equal(f.calls.length, 200);
  assert.deepEqual(pagesOf(f.calls).at(-1), [9951, 50]);
});

test('paging cap: a start that does not align with the page size still clamps (start 5, 10000 hits)', async () => {
  const f = fakeFetch(almaLike(10_000, PAGING_LIMIT_XML));
  let n = 0;
  for await (const _ of SruClientBuilder.create(BASE, options(f)).query(fakeQuery).startRecord(5).getAllRecords()) {
    n++;
  }
  assert.equal(n, 9996);
  assert.deepEqual(pagesOf(f.calls).at(-1), [9955, 46]);
});

test('allowPartial: warns, yields up to position 10000 and stops without asking for 10001', async () => {
  const f = fakeFetch(almaLike(12_345, PAGING_LIMIT_XML));
  const logged: string[] = [];
  const logger = { debug() {}, info() {}, error() {}, warn: (m: string) => logged.push(m) };
  let n = 0;
  for await (const _ of SruClientBuilder.create(BASE, { fetch: f.fetch, logger })
    .query(fakeQuery)
    .getAllRecords({ allowPartial: true })) {
    n++;
  }
  assert.equal(n, 10_000);
  assert.equal(logged.length, 1);
  assert.equal(f.calls.length, 200);
  assert.deepEqual(pagesOf(f.calls).at(-1), [9951, 50]);
});

test('allowPartial with startRecord 9951 clamps to 50, with 9960 to 41; beyond 10000 yields nothing', async () => {
  const f = fakeFetch(almaLike(12_345, PAGING_LIMIT_XML));
  const run = async (start: number): Promise<number> => {
    let n = 0;
    for await (const _ of SruClientBuilder.create(BASE, options(f))
      .query(fakeQuery)
      .startRecord(start)
      .getAllRecords({ allowPartial: true })) {
      n++;
    }
    return n;
  };
  assert.equal(await run(9960), 41);
  assert.deepEqual(pagesOf(f.calls), [[9960, 41]]);
  f.calls.length = 0;
  assert.equal(await run(10_001), 0);
  assert.equal(f.calls.length, 0);
});

test('getNumberOfRecords is not affected by the cap', async () => {
  const f = fakeFetch(almaLike(50_000, PAGING_LIMIT_XML));
  assert.equal(await SruClientBuilder.create(BASE, options(f)).query(fakeQuery).getNumberOfRecords(), 50_000);
});

test('abort while paging', async () => {
  const controller = new AbortController();
  const f = fakeFetch(almaLike(500, PAGING_LIMIT_XML));
  let n = 0;
  await assert.rejects(
    (async () => {
      for await (const _ of SruClientBuilder.create(BASE, options(f))
        .query(fakeQuery)
        .getAllRecords({ signal: controller.signal })) {
        if (++n === 60) {
          controller.abort(new Error('enough'));
        }
      }
    })(),
    /enough/,
  );
  assert.equal(f.calls.length, 2);
});

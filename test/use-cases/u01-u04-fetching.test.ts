import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Idx } from '../../src/generated/idx.ts';
import { SruPagingLimitError, SruQueryBuilder } from '../../src/index.ts';
import { almaLike, cqlOf, fakeFetch, pagesOf, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { testClient } from '../helpers/use-case.ts';

const RECORD_1 = readFixture('sru-responses/records-1.xml');
const PAGING_LIMIT = readFixture('use-cases/paging-limit.xml');

// U1: fetch one record by MMS ID (C1 `getRecord`, `HasHoldings`: first record of getAllRecords).
test('U1: getSingleRecord by MMS ID, and "take the first" of getAllRecords stops paging', async () => {
  const f = fakeFetch(() => xmlResponse(RECORD_1));
  const query = SruQueryBuilder.create(Idx.mmsId.equalTo('991000000000000101')).build();

  const record = await testClient(f.fetch).query(query).getSingleRecord();
  assert.ok(record?.getControlField('001'));
  assert.equal(cqlOf(f.calls[0] ?? ''), 'alma.mms_id == "991000000000000101"');

  // HasHoldings: `.findFirst()` on the stream; the lazy generator must not fetch page 2 and beyond
  const paged = fakeFetch(almaLike(122, PAGING_LIMIT));
  let first: string | undefined;
  for await (const r of testClient(paged.fetch).query(query).getAllRecords()) {
    first = r.getControlField('001')?.text;
    break;
  }
  assert.equal(first, '1');
  assert.equal(paged.calls.length, 1);

  // no hit: undefined (C1: `Optional.empty()`)
  const none = fakeFetch(() => xmlResponse(readFixture('use-cases/count-only.xml')));
  assert.equal(await testClient(none.fetch).query(query).getSingleRecord(), undefined);
});

// U2: build an OR query in a loop from an empty builder (C1 FindRelatedRecords).
test('U2: empty builder + or() in a loop; the first clause has no operator', () => {
  const numbers = ['(EXLNZ-41SLSP_NETWORK)991000000000000101', '100000001', '(IDSSG)000000001HSB01'];
  const builder = SruQueryBuilder.create();
  for (const n of numbers) {
    builder.or(Idx.otherSystemNumber.equalTo(n));
  }
  assert.equal(
    builder.build().cql,
    'alma.other_system_number == "(EXLNZ-41SLSP_NETWORK)991000000000000101"' +
      ' OR alma.other_system_number == "100000001"' +
      ' OR alma.other_system_number == "(IDSSG)000000001HSB01"',
  );
  // build() is pure (B10): building twice gives the same query
  assert.equal(builder.build().cql, builder.build().cql);
});

// U3: add clauses conditionally after create(clause) (C1 FindRootRecords: OR mms_id only if numeric).
test('U3: conditional or() after create(clause)', () => {
  const findRootRecord = (id: string): string => {
    const builder = SruQueryBuilder.create(Idx.otherSystemNumberActive_035.equalTo(id));
    if (/^[0-9]+$/.test(id)) {
      builder.or(Idx.mmsId.equalTo(id));
    }
    return builder.build().cql;
  };
  assert.equal(
    findRootRecord('991000000000000801'),
    'alma.other_system_number_active_035 == "991000000000000801" OR alma.mms_id == "991000000000000801"',
  );
  assert.equal(
    findRootRecord('(EXLNZ-41SLSP_NETWORK)991000000000000201'),
    'alma.other_system_number_active_035 == "(EXLNZ-41SLSP_NETWORK)991000000000000201"',
  );
});

// U4: complete large result sets; a failure must not truncate silently (C1 GetAllTitlesFromHSGProfs*, HSGDissImport).
test('U4: getAllRecords returns every record of a multi-page result', async () => {
  const f = fakeFetch(almaLike(122, PAGING_LIMIT));
  const query = SruQueryBuilder.create(Idx.creator.containsPhrase('Muster, Hans')).build();
  const ids: string[] = [];
  for await (const record of testClient(f.fetch).query(query).getAllRecords()) {
    ids.push(record.getControlField('001')?.text ?? '');
  }
  assert.equal(ids.length, 122);
  assert.equal(new Set(ids).size, 122);
  assert.deepEqual(pagesOf(f.calls), [
    [1, 50],
    [51, 50],
    [101, 50],
  ]);
});

test('U4: an HTTP error on page 2 throws instead of returning the first 50 records', async () => {
  const inner = almaLike(122, PAGING_LIMIT);
  const f = fakeFetch((url, call) => (call === 2 ? new Response('boom', { status: 500 }) : inner(url, call)));
  const seen: string[] = [];
  await assert.rejects(async () => {
    for await (const r of testClient(f.fetch).query('alma.title all "x"').getAllRecords()) {
      seen.push(r.getControlField('001')?.text ?? '');
    }
  }, /500/);
  assert.equal(seen.length, 50);
});

test('U4: more than 10000 hits throw SruPagingLimitError before anything is yielded', async () => {
  const f = fakeFetch(almaLike(12_345, PAGING_LIMIT));
  const seen: unknown[] = [];
  await assert.rejects(async () => {
    for await (const r of testClient(f.fetch).query('alma.title all "x"').getAllRecords()) {
      seen.push(r);
    }
  }, SruPagingLimitError);
  assert.equal(seen.length, 0);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertNoDiagnostics,
  parseSearchResponse,
  parseSearchResponseOrThrow,
  SruDiagnosticError,
  SruPagingLimitError,
} from '../../src/index.ts';
import { readFixture } from '../helpers/fixtures.ts';

test('parseSearchResponse: a page of records', () => {
  const response = parseSearchResponse(readFixture('sru-responses/records-1-to-50-of-122.xml'));
  assert.equal(response.numberOfRecords, 122);
  assert.equal(response.records.length, 50);
  assert.equal(response.nextRecordPosition, 51);
  assert.deepEqual(response.diagnostics, []);
  assert.equal(response.records[0]?.getControlField('001')?.text, '9911385014905506');
});

test('parseSearchResponse: last page has no nextRecordPosition, empty page has no records', () => {
  const last = parseSearchResponse(readFixture('sru-responses/records-101-to-122-of-122.xml'));
  assert.equal(last.records.length, 22);
  assert.equal(last.nextRecordPosition, undefined);
  const empty = parseSearchResponse(readFixture('sru-responses/records-151-to-end-of-122.xml'));
  assert.equal(empty.records.length, 0);
  assert.equal(empty.numberOfRecords, 122);
});

test('parseSearchResponse: count-only response still carries nextRecordPosition', () => {
  const response = parseSearchResponse(readFixture('use-cases/count-only.xml'));
  assert.equal(response.numberOfRecords, 706);
  assert.equal(response.records.length, 0);
  assert.equal(response.nextRecordPosition, 1);
});

test('parseSearchResponse: diagnostics response has numberOfRecords 0', () => {
  const response = parseSearchResponse(readFixture('use-cases/diagnostics.xml'));
  assert.equal(response.numberOfRecords, 0);
  assert.deepEqual(response.diagnostics, [{ uri: '200801', message: 'Catalog search has encountered an error' }]);
});

test('parseSearchResponse: recordSchema other than marcxml does not parse records', () => {
  const response = parseSearchResponse(readFixture('sru-responses/records-1.xml'), { recordSchema: 'dc' });
  assert.equal(response.records.length, 0);
  assert.equal(response.numberOfRecords, 1);
});

test('parseSearchResponse: not an SRU response', () => {
  assert.throws(() => parseSearchResponse('<html/>'), /searchRetrieveResponse/);
});

test('assertNoDiagnostics: generic diagnostic vs paging limit (200835)', () => {
  const generic = parseSearchResponse(readFixture('use-cases/diagnostics.xml'));
  assert.throws(
    () => assertNoDiagnostics(generic, 'http://x'),
    (error) =>
      error instanceof SruDiagnosticError && !(error instanceof SruPagingLimitError) && error.url === 'http://x',
  );
  const limit = parseSearchResponse(readFixture('use-cases/paging-limit.xml'));
  assert.throws(
    () => assertNoDiagnostics(limit),
    (error) => error instanceof SruPagingLimitError && error.limit === 10_000,
  );
});

test('parseSearchResponseOrThrow passes valid responses through', () => {
  assert.equal(parseSearchResponseOrThrow(readFixture('sru-responses/records-1.xml')).records.length, 1);
  assert.throws(() => parseSearchResponseOrThrow(readFixture('use-cases/diagnostics.xml')), SruDiagnosticError);
});

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { ExcelInputHelper, getRecordByMmsId, readMmsIdsFromExcel, writeResultsToExcel } from '../../src/excel/index.ts';
import { SruClientBuilder, silentLogger } from '../../src/index.ts';
import { cqlOf, fakeFetch, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { tempDir } from '../helpers/tmp.ts';

test('U16: Excel in -> getRecordByMmsId -> Excel out', async (t) => {
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const client = SruClientBuilder.create('http://localhost:9999/sru', { fetch: f.fetch, logger: silentLogger });

  const input = new URL('../fixtures/use-cases/edge-cases.xlsx', import.meta.url).pathname;
  const ids = await readMmsIdsFromExcel(input, 'A');
  assert.equal(ids.length, 4);

  const results = new Map<string, string[]>();
  for (const id of ids) {
    const record = await getRecordByMmsId(client, id);
    results.set(id, [record?.getControlField('001')?.text ?? '']);
  }
  assert.deepEqual(
    f.calls.map(cqlOf),
    ids.map((id) => `alma.mms_id == "${id}"`),
  );

  const out = join(await tempDir(t), 'out.xlsx');
  assert.equal(await writeResultsToExcel(out, results), out);
  const reader = new ExcelInputHelper(out, { logger: silentLogger });
  assert.deepEqual(await reader.loadColumn('A'), ids);
  assert.equal((await reader.loadColumn('B')).length, ids.length);
});

test('getRecordByMmsId: undefined if there is no record', async () => {
  const f = fakeFetch(() => xmlResponse(readFixture('use-cases/count-only.xml')));
  const client = SruClientBuilder.create('http://localhost:9999/sru', { fetch: f.fetch, logger: silentLogger });
  assert.equal(await getRecordByMmsId(client, '1'), undefined);
});

test('writeResultsToExcel: plain rows', async (t) => {
  const out = join(await tempDir(t), 'rows.xlsx');
  await writeResultsToExcel(out, [
    ['a', 'b'],
    ['c', 'd'],
  ]);
  assert.deepEqual(await new ExcelInputHelper(out, { logger: silentLogger }).loadColumn('B'), ['b', 'd']);
});

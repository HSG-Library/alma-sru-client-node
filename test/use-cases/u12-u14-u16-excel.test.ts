import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ExcelInputHelper,
  ExcelOutputHelper,
  getRecordByMmsId,
  readMmsIdsFromExcel,
  writeResultsToExcel,
} from '../../src/excel/index.ts';
import { silentLogger } from '../../src/index.ts';
import { fakeFetch, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { tempDir } from '../helpers/tmp.ts';
import { testClient } from '../helpers/use-case.ts';

const EDGE = new URL('../fixtures/use-cases/edge-cases.xlsx', import.meta.url).pathname;
const edge = new ExcelInputHelper(EDGE, { logger: silentLogger });

// U12: read one column: all values / numbers only / custom filter; first sheet (C1 all Excel scripts).
test('U12: loadColumn, loadNumbersColumn, loadColumnWithFilter on the first sheet; lowercase column as in C1', async () => {
  assert.equal((await edge.loadColumn('a')).length, 8);
  assert.deepEqual(await edge.loadNumbersColumn('A'), [
    '991001145239705501',
    '123456',
    '991070031889705501',
    '991070031889705500',
  ]);
  assert.deepEqual(await edge.loadColumnWithFilter('A', (s) => s.startsWith('abc')), ['abc-text']);
});

// U13: read two columns and pair them by row index; missing cells must not crash or shift rows (C1 HSGDissImport).
test('U13: HSGDissImport: columns A and D paired by index, missing cells give "" and keep the alignment', async () => {
  const dissNr = await edge.loadColumn('A');
  const sperrfrist = await edge.loadColumn('D');
  assert.equal(dissNr.length, sperrfrist.length);

  const result = new Map<string, string>();
  for (let i = 1; i < dissNr.length; i++) {
    result.set(dissNr[i] as string, sperrfrist[i] as string);
  }
  assert.equal(result.get('991001145239705501'), 'x');
  assert.equal(result.get('991070031889705501'), 'y');
  assert.equal(result.get('123456'), '', 'short row: no D cell');
  assert.equal(result.get(''), 'tail (A and B missing in last row)', 'row 8: the A cell is missing, D is not shifted');
});

// U14: write rows / rows with a bold lead column; the output is the input of the next script (C1 GetNzMmsId -> FindRootRecords).
test('U14: GetNzMmsId output is read as FindRootRecords input (column B), insertion order kept', async (t) => {
  const dir = await tempDir(t);
  const file = join(dir, 'converted-NZ.xlsx');
  // GetNzMmsId: "Ensure every row has at least one value so column B is always written"; with U13 that hack is no longer needed
  const results = new Map<string, string[]>([
    ['991001145239705501', ['991000000000000101']],
    ['991070031889705501', []],
    ['991070031889705502', ['991000000000000103', '991000000000000104']],
  ]);
  await new ExcelOutputHelper(file).writeRowsWithLead(results);

  const next = new ExcelInputHelper(file, { logger: silentLogger });
  assert.deepEqual(await next.loadColumn('A'), [...results.keys()]);
  assert.deepEqual(await next.loadColumn('B'), ['991000000000000101', '', '991000000000000103']);
  assert.deepEqual(await next.loadNumbersColumn('B'), ['991000000000000101', '991000000000000103']);

  await new ExcelOutputHelper(join(dir, 'rows.xlsx')).writeRows([
    ['id', 'type'],
    ['1', 'physisch'],
  ]);
  assert.deepEqual(await new ExcelInputHelper(join(dir, 'rows.xlsx'), { logger: silentLogger }).loadColumn('B'), [
    'type',
    'physisch',
  ]);
});

// U16: script skeleton: base URL, input file, getRecord, read IDs from Excel, write results (C1 SruExcelInputOutputScript).
test('U16: script skeleton end to end with helper functions', async (t) => {
  const dir = await tempDir(t);
  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const client = testClient(f.fetch, 'https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK');

  const ids = await readMmsIdsFromExcel(EDGE, 'A');
  const results = new Map<string, string[]>();
  for (const id of ids) {
    const record = await getRecordByMmsId(client, id);
    results.set(id, record ? record.findSubFields('035', 'a').map((s) => s.text) : []);
  }
  const out = join(dir, 'out.xlsx');
  await writeResultsToExcel(out, results);
  assert.deepEqual(await new ExcelInputHelper(out, { logger: silentLogger }).loadColumn('A'), ids);
  assert.equal(f.calls.length, ids.length);
});

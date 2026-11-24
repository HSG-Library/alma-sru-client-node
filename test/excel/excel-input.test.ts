import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExcelInputHelper } from '../../src/excel/index.ts';
import { silentLogger } from '../../src/index.ts';
import { captureWarnings } from '../helpers/logger.ts';

const fixture = (name: string): string => new URL(`../fixtures/${name}`, import.meta.url).pathname;
const input = (name: string): ExcelInputHelper => new ExcelInputHelper(fixture(name), { logger: silentLogger });

// Ported from Java ExcelInputHelperTest (real Excel files, shared strings).
test('loadColumn: all rows of a column', async () => {
  const columnA = await input('xlsx/input-00.xlsx').loadColumn('A');
  assert.equal(columnA.length, 40);
  assert.equal(columnA[0], '1');
  assert.equal(columnA[39], '40');
});

test('loadNumbersColumn: digits only', async () => {
  const column = await input('xlsx/input-00.xlsx').loadNumbersColumn('C');
  assert.equal(column.length, 36);
  assert.equal(column[0], '1');
  assert.equal(column[35], '40');
});

test('loadColumnWithFilter: custom predicate', async () => {
  const column = await input('xlsx/input-00.xlsx').loadColumnWithFilter('C', (s) => s === 'Hello');
  assert.equal(column.length, 4);
  assert.ok(column.every((s) => s === 'Hello'));
});

test('loadNumbersColumn: 1129 IDs', async () => {
  const column = await input('xlsx/input-01.xlsx').loadNumbersColumn('A');
  assert.equal(column.length, 1129);
  assert.equal(column.at(-1), '991301810105506');
});

// Java found 4713 here: cell A3712 is stored as a number (9.9104841424970547E+17, digits already lost in Excel).
// Java read it as scientific-notation text and silently dropped it; we keep it as digits and warn.
test('loadNumbersColumn: 4714 IDs, the one numeric cell with lost precision warns', async () => {
  const { result, warnings } = captureWarnings(() =>
    new ExcelInputHelper(fixture('xlsx/input-03.xlsx')).loadNumbersColumn('A'),
  );
  const column = await result;
  assert.equal(column.length, 4714);
  assert.equal(column.at(-1), '991170744126005501');
  assert.equal(column[3710], '991048414249705500');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /A3712/);
});

// Edge cases (test/fixtures/README.md): header row, missing cells, short rows, numbers vs text, second sheet.
const EDGE = 'use-cases/edge-cases.xlsx';

test('U13: loadColumn returns one entry per row, "" for missing cells, rows stay aligned', async () => {
  const helper = input(EDGE);
  const a = await helper.loadColumn('A');
  const b = await helper.loadColumn('B');
  const c = await helper.loadColumn('C');
  const d = await helper.loadColumn('D');
  assert.equal(a.length, 8);
  assert.deepEqual(
    [a.length, b.length, c.length, d.length],
    [8, 8, 8, 8],
    'short rows still produce an entry per column',
  );
  assert.deepEqual(a, [
    'mms_id',
    '991001145239705501',
    '',
    '123456',
    '991070031889705501',
    '991070031889705500',
    'abc-text',
    '',
  ]);
  assert.equal(b[2], 'Beta (A missing)');
  assert.equal(a[2], '', 'the row with the missing A cell keeps its place');
  assert.equal(d[7], 'tail (A and B missing in last row)');
  assert.equal(c[3], '');
});

test('column letters are case-insensitive', async () => {
  const helper = input(EDGE);
  assert.deepEqual(await helper.loadColumn('b'), await helper.loadColumn('B'));
});

test('loadNumbersColumn drops header, empty and text cells; text IDs keep all 18 digits', async () => {
  const ids = await input(EDGE).loadNumbersColumn('A');
  assert.deepEqual(ids, ['991001145239705501', '123456', '991070031889705501', '991070031889705500']);
});

test('reads the first sheet only', async () => {
  const b = await input(EDGE).loadColumn('B');
  assert.ok(!b.some((text) => text.toLowerCase().includes('sheet 2')));
});

test('a numeric cell beyond the safe integer range warns', async () => {
  const { result, warnings } = await (async () => {
    const out = captureWarnings(() => new ExcelInputHelper(fixture(EDGE)).loadColumn('A'));
    return { result: await out.result, warnings: out.warnings };
  })();
  assert.equal(result.length, 8);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /A6/);
});

test('invalid column throws RangeError', async () => {
  await assert.rejects(input(EDGE).loadColumn('1'), RangeError);
  await assert.rejects(input(EDGE).loadColumn(''), RangeError);
});

test('missing file rejects', async () => {
  await assert.rejects(input('xlsx/does-not-exist.xlsx').loadColumn('A'));
});

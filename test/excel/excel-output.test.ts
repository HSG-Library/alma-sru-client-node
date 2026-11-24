import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import { ExcelInputHelper, ExcelOutputHelper } from '../../src/excel/index.ts';
import { silentLogger } from '../../src/index.ts';
import { tempDir } from '../helpers/tmp.ts';

const reader = (path: string): ExcelInputHelper => new ExcelInputHelper(path, { logger: silentLogger });

// Ported from Java ExcelOutputHelperTest.
test('writeRows: rows and columns', async (t) => {
  const file = join(await tempDir(t), 'rows.xlsx');
  const rows = Array.from({ length: 5 }, () => ['1', '2', '3', '4']);
  assert.equal(await new ExcelOutputHelper(file).writeRows(rows), file);

  const columnA = await reader(file).loadNumbersColumn('A');
  assert.equal(columnA.length, 5);
  assert.ok(columnA.every((v) => v === '1'));
  const columnD = await reader(file).loadNumbersColumn('D');
  assert.equal(columnD.length, 5);
  assert.ok(columnD.every((v) => v === '4'));
});

test('writeRowsWithLead: lead column plus values', async (t) => {
  const file = join(await tempDir(t), 'lead.xlsx');
  const rows = new Map(['1st', '2nd', '3rd', '4th', '5th'].map((k) => [k, ['1', '2', '3', '4']]));
  await new ExcelOutputHelper(file).writeRowsWithLead(rows);

  const columnA = await reader(file).loadColumn('A');
  assert.deepEqual(columnA, ['1st', '2nd', '3rd', '4th', '5th'], 'insertion order kept');
  const columnD = await reader(file).loadNumbersColumn('D');
  assert.equal(columnD.length, 5);
  assert.ok(columnD.every((v) => v === '3'));
});

test('writeRowsWithLead: lead cell is bold, sheet is named "Sheet 1", empty list gives lead cell only', async (t) => {
  const file = join(await tempDir(t), 'bold.xlsx');
  await new ExcelOutputHelper(file).writeRowsWithLead(
    new Map([
      ['a', ['x']],
      ['b', []],
    ]),
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.worksheets[0];
  assert.equal(sheet?.name, 'Sheet 1');
  assert.equal(sheet?.getCell('A1').font?.bold, true);
  assert.equal(sheet?.getCell('B1').font?.bold, undefined);
  assert.equal(sheet?.getCell('A2').text, 'b');
  assert.equal(sheet?.getCell('B2').text, '');
});

test('U14: 18-digit IDs stay text and column B of an output file is readable as the next input', async (t) => {
  const file = join(await tempDir(t), 'chain.xlsx');
  const ids = ['991001145239705501', '991070031889705501'];
  await new ExcelOutputHelper(file).writeRowsWithLead(
    new Map([
      ['in-1', [ids[0] as string]],
      ['in-2', [ids[1] as string]],
    ]),
  );
  assert.deepEqual(await reader(file).loadNumbersColumn('B'), ids);
});

test('empty strings round-trip as empty cells', async (t) => {
  const file = join(await tempDir(t), 'empty.xlsx');
  await new ExcelOutputHelper(file).writeRows([
    ['a', '', 'c'],
    ['', 'b'],
  ]);
  assert.deepEqual(await reader(file).loadColumn('A'), ['a', '']);
  assert.deepEqual(await reader(file).loadColumn('B'), ['', 'b']);
});

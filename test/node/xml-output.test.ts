import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseMarcRecords, silentLogger } from '../../src/index.ts';
import { saveEachRecord, saveSingleFile } from '../../src/node/index.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { snapshot } from '../helpers/marc.ts';
import { tempDir } from '../helpers/tmp.ts';

const opts = { logger: silentLogger };
const records12 = () => parseMarcRecords(readFixture('sru-responses/records-12.xml'));

// Ported from Java XmlOutputHelperTest.
test('saveSingleFile: 12 records in one file', async (t) => {
  const file = join(await tempDir(t), 'all.xml');
  assert.equal(await saveSingleFile(records12(), file, opts), file);
  const text = await readFile(file, 'utf8');
  assert.ok(text.startsWith('<?xml version="1.0" encoding="UTF-8"?><records>'));
  assert.equal(parseMarcRecords(text).length, 12);
});

test('saveEachRecord: one file per record, named by 001', async (t) => {
  const dir = await tempDir(t);
  const records = records12();
  const written = await saveEachRecord(records, dir, opts);
  assert.equal(written.length, 12);
  const files = (await readdir(dir)).sort();
  assert.equal(files.length, 12);
  assert.deepEqual(files, records.map((r) => `${r.getControlField('001')?.text}.xml`).sort());
});

test('saveEachRecord: file without 001 gets a fallback name; unsafe characters are replaced', async (t) => {
  const dir = await tempDir(t);
  const [record] = records12();
  assert.ok(record);
  const noId = parseMarcRecords(record.toXml())[0];
  assert.ok(noId);
  noId.getControlField('001')?.remove();
  const weird = parseMarcRecords(record.toXml())[0];
  assert.ok(weird);
  const field = weird.getControlField('001');
  assert.ok(field);
  field.text = '../x/y';

  await saveEachRecord([noId, weird], dir, opts);
  const files = await readdir(dir);
  assert.equal(files.length, 2);
  assert.ok(
    files.some((f) => /^record-\d{8}-\d{6}\d*-[0-9a-f]{8}\.xml$/.test(f)),
    files.join(),
  );
  assert.ok(files.includes('.._x_y.xml'), files.join());
});

test('saveEachRecord / saveSingleFile accept async iterables and create directories', async (t) => {
  const base = await tempDir(t);
  async function* gen() {
    yield* records12().slice(0, 3);
  }
  const file = join(base, 'a', 'b', 'c.xml');
  await saveSingleFile(gen(), file, opts);
  assert.equal(parseMarcRecords(await readFile(file, 'utf8')).length, 3);
  const written = await saveEachRecord(gen(), join(base, 'x', 'y'), opts);
  assert.equal(written.length, 3);
});

test('empty input writes a valid empty file', async (t) => {
  const file = join(await tempDir(t), 'empty.xml');
  await saveSingleFile([], file, opts);
  assert.equal(await readFile(file, 'utf8'), '<?xml version="1.0" encoding="UTF-8"?><records></records>');
});

// U10: grouped output, `&` escaped exactly once, edited records survive a save -> parse round trip.
test('U10: grouped output written twice and re-parsed; & and < escaped once', async (t) => {
  const dir = await tempDir(t);
  const records = parseMarcRecords(readFixture('use-cases/local-tags.xml'));
  assert.equal(records.length, 1);
  const record = records[0];
  assert.ok(record);
  const subField = record.findSubFields('502', 'o')[0];
  assert.ok(subField);
  subField.text = 'A & B < C';

  const groupA = join(dir, 'group-a.xml');
  const groupB = join(dir, 'group-b.xml');
  await saveSingleFile([record], groupA, opts);
  await saveSingleFile([record, record], groupB, opts);

  const textA = await readFile(groupA, 'utf8');
  assert.ok(textA.includes('A &amp; B &lt; C'));
  assert.ok(!textA.includes('&amp;amp;'));
  const reparsedA = parseMarcRecords(textA);
  assert.equal(reparsedA.length, 1);
  assert.deepEqual(snapshot(reparsedA[0] as typeof record), snapshot(record));
  assert.equal(parseMarcRecords(await readFile(groupB, 'utf8')).length, 2);

  // overwriting an existing file replaces it
  await saveSingleFile([], groupB, opts);
  assert.equal(parseMarcRecords(await readFile(groupB, 'utf8').catch(() => '')).length, 0);
});

test('pretty option indents the output', async (t) => {
  const file = join(await tempDir(t), 'pretty.xml');
  await saveSingleFile(records12().slice(0, 1), file, { ...opts, pretty: true });
  const text = await readFile(file, 'utf8');
  assert.ok(text.includes('\n  <leader>'));
  assert.equal(parseMarcRecords(text).length, 1);
});

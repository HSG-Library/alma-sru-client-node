import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseMarcRecord, parseMarcRecords, silentLogger } from '../../src/index.ts';
import { saveEachRecord, saveSingleFile } from '../../src/node/index.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { snapshot } from '../helpers/marc.ts';
import { tempDir } from '../helpers/tmp.ts';

const opts = { logger: silentLogger };
const localTags = () => parseMarcRecord(readFixture('use-cases/local-tags.xml'));

/** The edit chain of C1 HSGDissImport, step by step. */
function dissImportEdit(record: ReturnType<typeof localTags>): void {
  for (const field of record.findDataFields('035')) field.remove();
  record.getControlField('001')?.remove();
  record.getControlField('005')?.remove();
  record.findDataFields('AVA')[0]?.remove();
  for (const sub of record.findSubFields('990', 'b')) {
    if (sub.text.toLowerCase() === 'icapture') sub.parent?.remove();
  }
  const dissNr = record.findSubFields('502', 'o')[0]?.text ?? '-';
  record.addDataField('857').addSubField('u', `Dis${dissNr}.pdf`);
  const sub990a = record.findSubFields('990', 'a')[0];
  if (sub990a) sub990a.text = sub990a.text.replace(/(10\.1234\/)(.*)/, '$1EL-$2');
}

// U9: edit records (remove fields, remove the parent of a subfield, add field + subfield, change text).
test('U9: HSGDissImport edit chain, serialized and re-parsed', () => {
  const record = localTags();
  assert.equal(record.findDataFields('990').length, 2);
  dissImportEdit(record);

  assert.equal(record.findDataFields('035').length, 0);
  assert.equal(record.getControlField('001'), undefined);
  assert.equal(record.getControlField('005'), undefined);
  assert.equal(record.findDataFields('AVA').length, 0);
  assert.equal(record.findDataFields('AVE').length, 1, 'only the first AVA is removed, AVE stays');
  assert.deepEqual(
    record.findDataFields('990').flatMap((f) => f.subFields.map((s) => s.text)),
    ['Keep this one', 'other'],
    'the 990 with $b iCapture is gone as a whole',
  );
  assert.equal(record.findSubFields('857', 'u')[0]?.text, 'DisDiss. Univ. St.Gallen & Co, Nr. 1234.pdf');

  const reparsed = parseMarcRecord(record.toXml());
  assert.deepEqual(snapshot(reparsed), snapshot(record));
});

test('U9: a removed field is detached; a subfield knows its parent field', () => {
  const record = localTags();
  const sub = record.findSubFields('990', 'b')[0];
  const parent = sub?.parent;
  assert.equal(parent?.tag, '990');
  parent?.remove();
  assert.equal(parent?.parent, undefined);
  assert.equal(record.findDataFields('990').length, 1);
});

// U10: grouped output (one XML file per group), `&` escaped exactly once (C1 HSGDissImport: "happens on save").
test('U10: records grouped into several files; & escaped exactly once; files re-parse to the same records', async (t) => {
  const dir = await tempDir(t);
  const records = [localTags(), localTags(), localTags()];
  records.forEach((r, i) => {
    dissImportEdit(r);
    r.addDataField('999').addSubField('a', `group ${i % 2} & more`);
  });
  const byGroup = new Map<string, typeof records>();
  records.forEach((r, i) => {
    const key = i % 2 === 0 ? 'keine' : '2027-01-01';
    byGroup.set(key, [...(byGroup.get(key) ?? []), r]);
  });
  for (const [key, group] of byGroup) {
    await saveSingleFile(group, join(dir, `hsg_diss_${key}.xml`), opts);
  }
  assert.deepEqual((await readdir(dir)).sort(), ['hsg_diss_2027-01-01.xml', 'hsg_diss_keine.xml']);

  const text = await readFile(join(dir, 'hsg_diss_keine.xml'), 'utf8');
  assert.ok(text.includes('Diss. Univ. St.Gallen &amp; Co'));
  assert.ok(text.includes('group 0 &amp; more'));
  assert.ok(!text.includes('&amp;amp;'));
  const reparsed = parseMarcRecords(text);
  assert.equal(reparsed.length, 2);
  assert.deepEqual(
    reparsed.map(snapshot),
    [records[0], records[2]].map((r) => snapshot(r as (typeof records)[number])),
  );
  assert.equal(parseMarcRecords(await readFile(join(dir, 'hsg_diss_2027-01-01.xml'), 'utf8')).length, 1);
});

// U11: one file / one file per record (C1 BasicQueryWithXMLResult, C3 FindSomething).
test('U11: saveSingleFile and saveEachRecord', async (t) => {
  const dir = await tempDir(t);
  const records = parseMarcRecords(readFixture('sru-responses/records-12.xml'));
  await saveSingleFile(records, join(dir, 'single', 'all.xml'), opts);
  assert.equal(parseMarcRecords(await readFile(join(dir, 'single', 'all.xml'), 'utf8')).length, 12);

  const written = await saveEachRecord(records, join(dir, 'each'), opts);
  assert.equal(written.length, 12);
  assert.deepEqual(
    (await readdir(join(dir, 'each'))).sort(),
    records.map((r) => `${r.getControlField('001')?.text}.xml`).sort(),
  );
});

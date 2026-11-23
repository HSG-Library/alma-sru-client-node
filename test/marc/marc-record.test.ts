import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MarcRecord, parseMarcRecord, parseMarcRecords } from '../../src/index.ts';
import { readFixture } from '../helpers/fixtures.ts';

const fixtureRecord = (file: string): MarcRecord => parseMarcRecord(readFixture(file));
const texts = (items: readonly { text: string }[]): string[] => items.map((i) => i.text);

// --- Ported from Java MarcRecordTest -------------------------------------------------------------------------

const queryTestRecord = (): MarcRecord => fixtureRecord('sru-responses/records-1-modified-for-query-test.xml');

test('testFindDataField (indicator semantics as Java: no indicators = any, given = exact, blank = space)', () => {
  const record = queryTestRecord();
  const subA = (fields: ReturnType<MarcRecord['findDataFields']>): (string | undefined)[] =>
    fields.map((f) => f.findSubField('a')?.text);

  assert.equal(record.findDataFields('999').length, 4);
  assert.deepEqual(subA(record.findDataFields('999', { ind1: '1' })), ['test-999-1-a']);
  assert.deepEqual(subA(record.findDataFields('999', { ind2: '2' })), ['test-999-2-a']);
  assert.deepEqual(subA(record.findDataFields('999', { ind1: '1', ind2: '2' })), ['test-999-1-2-a']);
  assert.deepEqual(subA(record.findDataFields('999', { ind1: '1', ind2: ' ' })), ['test-999-1-a']);
  assert.deepEqual(subA(record.findDataFields('999', { ind1: '1', ind2: '' })), ['test-999-1-a']);
  assert.deepEqual(record.findDataFields('999', { ind1: 'wrong' }), []);
  assert.deepEqual(subA(record.findDataFields('999', { ind1: undefined, ind2: undefined })), ['test-999-a']);
  assert.deepEqual(subA(record.findDataFields('999', {})), ['test-999-a']);
});

test('testFindSubField', () => {
  const record = queryTestRecord();
  assert.equal(record.findSubFields('999', 'a').length, 4);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind1: '1' })), ['test-999-1-a']);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind2: '2' })), ['test-999-2-a']);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind1: '1', ind2: '2' })), ['test-999-1-2-a']);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind1: '1', ind2: ' ' })), ['test-999-1-a']);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind1: '1', ind2: '' })), ['test-999-1-a']);
  assert.deepEqual(record.findSubFields('999', 'a', { ind1: 'wrong' }), []);
  assert.deepEqual(texts(record.findSubFields('999', 'a', { ind1: '' })), ['test-999-a']);
});

test('testGetLeader', () => {
  const leader = queryTestRecord().getLeader();
  assert.ok(leader);
  assert.equal(leader.subfieldCount, '2');
  assert.equal(leader.recordStatus, 'n');
  assert.equal(leader.typeOfRecord, 'a');
});

// --- Model ---------------------------------------------------------------------------------------------------

test('getLeader is undefined unless the leader has exactly 24 characters', () => {
  assert.equal(new MarcRecord('too short').getLeader(), undefined);
  assert.equal(new MarcRecord().getLeader(), undefined);
  assert.equal(new MarcRecord('00910nam a2200217uc 4500').getLeader()?.bibliographicLevel, 'm');
});

test('getControlField returns the first match or undefined', () => {
  const record = new MarcRecord();
  record.addControlField('001', 'a');
  record.addControlField('001', 'b');
  assert.equal(record.getControlField('001')?.text, 'a');
  assert.equal(record.getControlField('005'), undefined);
});

test('getAllDataFields / findDataFields / findSubFields return copies (safe to remove while iterating)', () => {
  const record = new MarcRecord();
  for (const text of ['1', '2', '3']) {
    record.addDataField('999').addSubField('a', text);
  }
  for (const field of record.findDataFields('999')) {
    field.remove();
  }
  assert.equal(record.dataFields.length, 0);
  assert.deepEqual(record.getAllDataFields(), []);
});

test('addDataField defaults indicators to a space; addSubField appends', () => {
  const record = new MarcRecord();
  const field = record.addDataField('857');
  assert.equal(field.ind1, ' ');
  assert.equal(field.ind2, ' ');
  field.addSubField('u', 'http://example.org');
  field.addSubField('z', 'note');
  assert.deepEqual(
    field.subFields.map((s) => s.code),
    ['u', 'z'],
  );
  assert.equal(field.findSubField('z')?.text, 'note');
  assert.equal(field.findSubField('x'), undefined);
  assert.equal(record.addDataField('856', '4', '0').ind1, '4');
});

test('parent links and remove(): SubField → DataField → MarcRecord', () => {
  const record = new MarcRecord();
  const field = record.addDataField('990');
  const a = field.addSubField('a', 'x');
  const b = field.addSubField('b', 'y');
  assert.equal(a.parent, field);
  assert.equal(field.parent, record);

  a.remove();
  assert.deepEqual(field.subFields, [b]);
  assert.equal(a.parent, undefined);
  a.remove(); // no-op

  b.parent?.remove();
  assert.deepEqual(record.dataFields, []);
  assert.equal(field.parent, undefined);
  assert.equal(b.parent, field); // removing the field does not detach its subfields from it
});

test('ControlField remove() and text setter', () => {
  const record = new MarcRecord();
  const f001 = record.addControlField('001', '1');
  const f005 = record.addControlField('005', '2');
  f005.text = 'changed';
  f001.remove();
  assert.deepEqual(
    record.controlFields.map((f) => [f.tag, f.text]),
    [['005', 'changed']],
  );
  assert.equal(f001.parent, undefined);
});

test('tags are arbitrary strings: local tags work like numeric ones (U8)', () => {
  const record = new MarcRecord();
  record.addDataField('AVE').addSubField('m', 'x');
  assert.equal(record.findDataFields('AVE').length, 1);
  assert.equal(record.findSubFields('AVE', 'm')[0]?.text, 'x');
  assert.deepEqual(record.findDataFields('AVA'), []);
});

// --- Use cases on fixtures -----------------------------------------------------------------------------------

test('U1/U5: linking fields 773/776/800/810/811/830 $w and 035 $a', () => {
  const record = fixtureRecord('use-cases/linking-fields.xml');
  const w = (tag: string): string[] => texts(record.findSubFields(tag, 'w'));
  assert.deepEqual(w('773'), ['(EXLNZ-41SLSP_NETWORK)991000000000000201']);
  assert.deepEqual(w('776'), ['(EXLNZ-41SLSP_NETWORK)991000000000000301']);
  assert.deepEqual(w('800'), ['(EXLNZ-41SLSP_NETWORK)991000000000000401']);
  assert.deepEqual(w('810'), ['(EXLNZ-41SLSP_NETWORK)991000000000000501']);
  assert.deepEqual(w('811'), ['(EXLNZ-41SLSP_NETWORK)991000000000000601']);
  assert.deepEqual(w('830'), ['(EXLNZ-41SLSP_NETWORK)991000000000000701', '991000000000000801']);
  assert.deepEqual(texts(record.findSubFields('035', 'a')), [
    '(EXLNZ-41SLSP_NETWORK)991000000000000101',
    '(swissbib)100000001-41slsp_network',
    '100000001',
    '(IDSSG)000000001HSB01',
  ]);
  assert.deepEqual(texts(record.findSubFields('773', 'g')), ['Bd. 3']);
  assert.equal(record.getControlField('001')?.text, '991000000000000101');
});

test('U6: whole data fields, join all subfields', () => {
  const record = fixtureRecord('use-cases/linking-fields.xml');
  const title = record.findDataFields('245')[0];
  assert.equal(title?.subFields.map((s) => s.text).join(' '), 'Linking fields test record all link tags');
  const real = fixtureRecord('sru-responses/records-1.xml');
  assert.equal(real.findDataFields('245')[0]?.subFields.length, 3);
  assert.equal(real.findDataFields('700').length, 1);
});

test('U7: leader positions (bibliographic level)', () => {
  assert.equal(fixtureRecord('use-cases/analytical.xml').getLeader()?.bibliographicLevel, 'a');
  assert.equal(fixtureRecord('sru-responses/records-1.xml').getLeader()?.bibliographicLevel, 'm');
  assert.equal(fixtureRecord('use-cases/analytical.xml').getLeader()?.typeOfRecord, 'a');
});

test('U8: non-numeric local tags AVE / AVA, 852 holdings, 990, 502 $o', () => {
  const record = fixtureRecord('use-cases/local-tags.xml');
  assert.equal(record.findDataFields('AVE').length, 1);
  assert.equal(record.findDataFields('AVA').length, 1);
  assert.equal(record.findSubFields('AVA', 'd')[0]?.text, 'D 123');
  assert.equal(record.findDataFields('852').length, 1);
  assert.equal(record.findDataFields('990').length, 2);
  assert.equal(record.findSubFields('502', 'o')[0]?.text, 'Diss. Univ. St.Gallen & Co, Nr. 1234');
  assert.equal(record.findSubFields('AVE', 'm')[0]?.text, 'Link & Portfolio');
  assert.equal(fixtureRecord('sru-responses/records-1.xml').findDataFields('AVE').length, 0);
});

test('18-digit MMS IDs stay strings (beyond 2^53)', () => {
  const id = fixtureRecord('sru-responses/records-1.xml').getControlField('001')?.text;
  assert.equal(id, '991001145239705501');
  assert.notEqual(String(Number(id)), id);
});

test('special characters in text are plain in the model (decoded once)', () => {
  const record = fixtureRecord('use-cases/local-tags.xml');
  assert.equal(record.findSubFields('245', 'a')[0]?.text, 'Müller & Söhne <GmbH> "Test"');
  assert.equal(record.findSubFields('245', 'b')[0]?.text, 'R&D');
  assert.equal(record.findSubFields('856', 'u')[0]?.text, 'https://example.org/a?x=1&y=2');
});

test('U9: edit chain (HSGDissImport): remove fields, remove parent of a subfield, add field, change text', () => {
  const record = fixtureRecord('use-cases/local-tags.xml');

  for (const tag of ['035', 'AVA']) {
    for (const field of record.findDataFields(tag)) {
      field.remove();
    }
  }
  record.getControlField('001')?.remove();
  record.getControlField('005')?.remove();

  for (const subField of record.findSubFields('990', 'b')) {
    if (subField.text === 'iCapture') {
      subField.parent?.remove(); // remove the whole 990
    }
  }
  for (const subField of record.findSubFields('990', 'a')) {
    subField.text = subField.text.replace(/Keep/, 'Kept');
  }
  record.addDataField('857', '4', '0').addSubField('u', 'https://example.org/x?a=1&b=2');
  record.findSubFields('502', 'o')[0]?.remove();

  const xml = record.toXml();
  const edited = parseMarcRecord(xml);

  assert.equal(edited.getControlField('001'), undefined);
  assert.equal(edited.getControlField('005'), undefined);
  assert.equal(edited.getControlField('008')?.text, '260102s2026    sz            000 0 ger d');
  assert.deepEqual(edited.findDataFields('035'), []);
  assert.deepEqual(edited.findDataFields('AVA'), []);
  assert.equal(edited.findDataFields('AVE').length, 1);
  assert.deepEqual(texts(edited.findSubFields('990', 'a')), ['Kept this one']);
  assert.equal(edited.findSubFields('990', 'b').length, 1);
  assert.equal(edited.findSubFields('990', 'b')[0]?.text, 'other');
  assert.deepEqual(texts(edited.findSubFields('857', 'u')), ['https://example.org/x?a=1&b=2']);
  assert.equal(edited.findSubFields('857', 'u')[0]?.parent?.ind1, '4');
  assert.equal(edited.findDataFields('502').length, 1);
  assert.deepEqual(edited.findSubFields('502', 'o'), []);

  // '&' is escaped exactly once
  assert.ok(xml.includes('a=1&amp;b=2'));
  assert.ok(!xml.includes('&amp;amp;'));
  assert.ok(xml.includes('Link &amp; Portfolio'));
  assert.ok(!xml.includes('Link &amp;amp; Portfolio'));
});

test('U10: `&amp;` in source → `&` in model → `&amp;` once in output, also after several rounds', () => {
  let record = fixtureRecord('use-cases/local-tags.xml');
  for (let round = 0; round < 3; round++) {
    const xml = record.toXml();
    assert.ok(xml.includes('Link &amp; Portfolio'), `round ${round}`);
    assert.ok(xml.includes('Müller &amp; Söhne &lt;GmbH&gt; &quot;Test&quot;'), `round ${round}`);
    assert.ok(!xml.includes('&amp;amp;'), `round ${round}`);
    record = parseMarcRecord(xml);
  }
  assert.equal(record.findSubFields('AVE', 'm')[0]?.text, 'Link & Portfolio');
});

test('a record of a saved <records> file parses back to the same records (U10: grouped output)', () => {
  const originals = parseMarcRecords(readFixture('use-cases/example-data-10-records.xml'));
  const file = `<?xml version="1.0" encoding="UTF-8"?><records>${originals.map((r) => r.toXml()).join('')}</records>`;
  const reparsed = parseMarcRecords(file);
  assert.equal(reparsed.length, originals.length);
  assert.deepEqual(
    reparsed.map((r) => r.toXml()),
    originals.map((r) => r.toXml()),
  );
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Idx } from '../../src/generated/idx.ts';
import { parseMarcRecord, SruQueryBuilder } from '../../src/index.ts';
import { cqlOf, fakeFetch, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { testClient } from '../helpers/use-case.ts';

const LINKING = parseMarcRecord(readFixture('use-cases/linking-fields.xml'));
const LOCAL = parseMarcRecord(readFixture('use-cases/local-tags.xml'));
const ANALYTICAL = parseMarcRecord(readFixture('use-cases/analytical.xml'));

// U5: follow linking fields 773/776/800/810/811/830 $w and 035 $a (C1 FindRootRecords, FindRelatedRecords, GetNzMmsId).
test('U5: FindRootRecords: collect $w of all linking fields, then one query per id (OR mms_id only if numeric)', async () => {
  const linked = ['773', '776', '800', '810', '811', '830'].flatMap((tag) =>
    LINKING.findSubFields(tag, 'w').map((s) => s.text),
  );
  assert.deepEqual(linked, [
    '(EXLNZ-41SLSP_NETWORK)991000000000000201',
    '(EXLNZ-41SLSP_NETWORK)991000000000000301',
    '(EXLNZ-41SLSP_NETWORK)991000000000000401',
    '(EXLNZ-41SLSP_NETWORK)991000000000000501',
    '(EXLNZ-41SLSP_NETWORK)991000000000000601',
    '(EXLNZ-41SLSP_NETWORK)991000000000000701',
    '991000000000000801',
  ]);

  const f = fakeFetch(() => xmlResponse(readFixture('sru-responses/records-1.xml')));
  const client = testClient(f.fetch, 'https://eu03.alma.exlibrisgroup.com/view/sru/41SLSP_NETWORK');
  const roots: string[] = [];
  for (const id of linked) {
    const builder = SruQueryBuilder.create(Idx.otherSystemNumberActive_035.equalTo(id));
    if (/^[0-9]+$/.test(id)) {
      builder.or(Idx.mmsId.equalTo(id));
    }
    for await (const record of client.query(builder.build()).getAllRecords()) {
      const mmsId = record.getControlField('001')?.text;
      if (mmsId !== undefined) {
        roots.push(mmsId);
      }
    }
  }
  assert.equal(roots.length, linked.length);
  const cqls = f.calls.map(cqlOf);
  assert.equal(cqls.filter((c) => c.includes('alma.mms_id')).length, 1, 'only the numeric id adds mms_id');
  assert.ok(cqls.at(-1)?.endsWith('OR alma.mms_id == "991000000000000801"'));
});

test('U5: GetNzMmsId: 035 $a with the NZ prefix (case-insensitive) gives the NZ MMS ID', () => {
  const values = LINKING.findSubFields('035', 'a').map((s) => s.text);
  assert.equal(values.length, 4);
  const prefix = '(exlnz-41slsp_network)';
  const nz = values.filter((v) => v.toLowerCase().startsWith(prefix)).map((v) => v.slice(prefix.length));
  assert.deepEqual(nz, ['991000000000000101']);
});

// U6: read whole data fields and join all subfields (C1 GetAllTitles*: 245, 1xx, 7xx).
test('U6: join all subfields of every 245 / 100 field; missing fields give an empty string', () => {
  const joined = (tag: string): string =>
    LOCAL.findDataFields(tag)
      .flatMap((field) => field.subFields.map((s) => s.text))
      .join(', ');
  assert.equal(joined('245'), 'Müller & Söhne <GmbH> "Test", R&D');
  assert.equal(joined('100'), '');
  assert.equal(joined('710'), '');
});

// U7: leader positions (C1 GetType: bibliographic level `a` = analytical).
test('U7: bibliographic level from the leader', () => {
  assert.equal(ANALYTICAL.getLeader()?.bibliographicLevel, 'a');
  assert.equal(LOCAL.getLeader()?.bibliographicLevel, 'm');
  assert.equal(parseMarcRecord('<record><controlfield tag="001">1</controlfield></record>').getLeader(), undefined);
});

// U8: non-numeric local tags and holdings fields (C1 GetType: AVE; HasHoldings: 852 $a; HSGDissImport: AVA).
test('U8: findDataFields works for AVE / AVA / 852 / 990 like for numeric tags', () => {
  const type = (r: typeof LOCAL): string => {
    if (r.getLeader()?.bibliographicLevel === 'a') {
      return 'analytisch';
    }
    return r.findDataFields('AVE').length > 0 ? 'elektronisch' : 'physisch';
  };
  assert.equal(type(LOCAL), 'elektronisch');
  assert.equal(type(ANALYTICAL), 'analytisch');
  assert.equal(LOCAL.findDataFields('AVA').length, 1);
  assert.equal(LOCAL.findDataFields('ave').length, 0, 'tags are case-sensitive');
  assert.equal(LOCAL.findDataFields('XYZ').length, 0);
  // HasHoldings reads 852 $a; this record has $b/$c/$h only, so the list is empty (not a crash)
  assert.deepEqual(
    LOCAL.findSubFields('852', 'a').map((s) => s.text),
    [],
  );
  assert.deepEqual(
    LOCAL.findSubFields('852', 'h').map((s) => s.text),
    ['D 123'],
  );
  assert.equal(LOCAL.findSubFields('990', 'b').length, 2);
});

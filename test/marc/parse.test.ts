import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMarcRecord, parseMarcRecords } from '../../src/index.ts';
import { decodeXmlEntities } from '../../src/util/xml.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { snapshot } from '../helpers/marc.ts';

const record = (inner: string, attrs = ''): string =>
  `<record xmlns="http://www.loc.gov/MARC21/slim"${attrs}>${inner}</record>`;

test('parseMarcRecords: SRU responses, in document order', () => {
  const pages = [
    ['sru-responses/records-1-to-50-of-122.xml', 50],
    ['sru-responses/records-51-to-100-of-122.xml', 50],
    ['sru-responses/records-101-to-122-of-122.xml', 22],
    ['sru-responses/records-1.xml', 1],
    ['sru-responses/records-12.xml', 12],
    ['use-cases/example-data-10-records.xml', 10],
  ] as const;
  for (const [file, count] of pages) {
    assert.equal(parseMarcRecords(readFixture(file)).length, count, file);
  }
  const ids = pages
    .slice(0, 3)
    .flatMap(([file]) => parseMarcRecords(readFixture(file)).map((r) => r.getControlField('001')?.text));
  assert.equal(ids.length, 122);
  assert.equal(new Set(ids).size, 122);
});

test('parseMarcRecords: responses without records give an empty list', () => {
  for (const file of [
    'sru-responses/records-151-to-end-of-122.xml',
    'use-cases/count-only.xml',
    'use-cases/diagnostics.xml',
    'use-cases/paging-limit.xml',
  ]) {
    assert.deepEqual(parseMarcRecords(readFixture(file)), [], file);
  }
});

test('parseMarcRecords: bare record, saved <records> file, namespace prefix', () => {
  const bare = record('<leader>00910nam a2200217uc 4500</leader><controlfield tag="001">1</controlfield>');
  assert.equal(parseMarcRecords(bare).length, 1);
  assert.equal(parseMarcRecords(`<?xml version="1.0" encoding="UTF-8"?><records>${bare}${bare}</records>`).length, 2);

  const prefixed =
    '<marc:record xmlns:marc="http://www.loc.gov/MARC21/slim"><marc:leader>00910nam a2200217uc 4500</marc:leader>' +
    '<marc:controlfield tag="001">7</marc:controlfield>' +
    '<marc:datafield tag="245" ind1="0" ind2="0"><marc:subfield code="a">T</marc:subfield></marc:datafield></marc:record>';
  const [parsed] = parseMarcRecords(prefixed);
  assert.equal(parsed?.getControlField('001')?.text, '7');
  assert.equal(parsed?.findSubFields('245', 'a')[0]?.text, 'T');
});

test('parseMarcRecord: first record; throws if there is none', () => {
  const first = parseMarcRecord(readFixture('sru-responses/records-1-to-50-of-122.xml'));
  assert.equal(
    first.getControlField('001')?.text,
    parseMarcRecords(readFixture('sru-responses/records-1-to-50-of-122.xml'))[0]?.getControlField('001')?.text,
  );
  assert.throws(() => parseMarcRecord(readFixture('use-cases/count-only.xml')), /No MARC record/);
});

// --- one test per central parser option (plan §9: "one test per option") ---

test('parser option parseTagValue=false: MMS IDs beyond 2^53 and numeric-looking text stay strings', () => {
  const [r] = parseMarcRecords(
    record(
      '<controlfield tag="001">991001145239705501</controlfield><datafield tag="020" ind1=" " ind2=" "><subfield code="a">0042</subfield></datafield>',
    ),
  );
  assert.equal(r?.getControlField('001')?.text, '991001145239705501');
  assert.equal(r?.findSubFields('020', 'a')[0]?.text, '0042');
});

test('parser option parseAttributeValue=false: tag, indicators and code stay strings', () => {
  const [r] = parseMarcRecords(
    record('<datafield tag="035" ind1="1" ind2="0"><subfield code="9">x</subfield></datafield>'),
  );
  const field = r?.dataFields[0];
  assert.equal(field?.tag, '035');
  assert.equal(field?.ind1, '1');
  assert.equal(field?.ind2, '0');
  assert.equal(field?.subFields[0]?.code, '9');
});

test('parser option trimValues=false: whitespace in leader and text is kept', () => {
  const leader = ' 0910nam a2200217uc 450 ';
  assert.equal(leader.length, 24);
  const [r] = parseMarcRecords(
    record(
      `<leader>${leader}</leader><controlfield tag="008"> </controlfield><datafield tag="245" ind1=" " ind2=" "><subfield code="a">  two  spaces </subfield><subfield code="b"> </subfield><subfield code="c">line1\nline2</subfield></datafield>`,
    ),
  );
  assert.equal(r?.leader, leader);
  assert.equal(r?.getLeader()?.raw, leader);
  assert.equal(r?.getControlField('008')?.text, ' ');
  const subs = r?.dataFields[0]?.subFields.map((s) => s.text);
  assert.deepEqual(subs, ['  two  spaces ', ' ', 'line1\nline2']);
});

test('parser option isArray: a single datafield / subfield / controlfield is still a list', () => {
  const [r] = parseMarcRecords(
    record(
      '<controlfield tag="001">1</controlfield><datafield tag="245" ind1=" " ind2=" "><subfield code="a">only</subfield></datafield>',
    ),
  );
  assert.equal(r?.controlFields.length, 1);
  assert.equal(r?.dataFields.length, 1);
  assert.equal(r?.dataFields[0]?.subFields.length, 1);
});

test('parser option isArray: a response with a single record still yields one record', () => {
  assert.equal(parseMarcRecords(readFixture('sru-responses/records-1.xml')).length, 1);
});

test('empty elements: empty subfield / control field text is the empty string', () => {
  const [r] = parseMarcRecords(
    record(
      '<controlfield tag="001"/><datafield tag="245" ind1=" " ind2=" "><subfield code="a"/><subfield code="b"></subfield></datafield>',
    ),
  );
  assert.equal(r?.getControlField('001')?.text, '');
  assert.deepEqual(
    r?.dataFields[0]?.subFields.map((s) => [s.code, s.text]),
    [
      ['a', ''],
      ['b', ''],
    ],
  );
});

test('entities are decoded exactly once, including numeric character references', () => {
  const [r] = parseMarcRecords(
    record(
      '<datafield tag="245" ind1=" " ind2=" "><subfield code="a">A &amp; B &lt;c&gt; &quot;q&quot; &apos;x&apos;</subfield><subfield code="b">&amp;amp; &#38;lt; &#233; &#xE9; &#x1F600;</subfield><subfield code="c">&nbsp; &unknown;</subfield></datafield>',
    ),
  );
  const [a, b, c] = r?.dataFields[0]?.subFields.map((s) => s.text) ?? [];
  assert.equal(a, 'A & B <c> "q" \'x\'');
  assert.equal(b, '&amp; &lt; é é 😀');
  assert.equal(c, '&nbsp; &unknown;'); // not an XML entity: left alone
});

test('entities in attribute values are decoded too', () => {
  const [r] = parseMarcRecords(
    record('<datafield tag="245" ind1=" " ind2=" "><subfield code="&amp;">x</subfield></datafield>'),
  );
  assert.equal(r?.dataFields[0]?.subFields[0]?.code, '&');
});

test('decodeXmlEntities: out-of-range numeric references are left alone', () => {
  assert.equal(decodeXmlEntities('&#x110000; &#99999999999;'), '&#x110000; &#99999999999;');
  assert.equal(decodeXmlEntities('no entities'), 'no entities');
});

test('missing or blank indicator attributes become a space', () => {
  const [r] = parseMarcRecords(record('<datafield tag="AVA" ind1="" /><datafield tag="AVE"/>'));
  assert.deepEqual(
    r?.dataFields.map((f) => [f.tag, f.ind1, f.ind2]),
    [
      ['AVA', ' ', ' '],
      ['AVE', ' ', ' '],
    ],
  );
});

test('a record without leader has an undefined leader', () => {
  const [r] = parseMarcRecords(record('<controlfield tag="001">1</controlfield>'));
  assert.equal(r?.leader, undefined);
  assert.equal(r?.getLeader(), undefined);
});

test('field order within control fields and within data fields is preserved (MARCXML: control fields first)', () => {
  const files = [
    'sru-responses/records-1-to-50-of-122.xml',
    'sru-responses/records-51-to-100-of-122.xml',
    'sru-responses/records-101-to-122-of-122.xml',
    'sru-responses/records-12.xml',
    'use-cases/example-data-10-records.xml',
    'use-cases/linking-fields.xml',
    'use-cases/local-tags.xml',
    'use-cases/analytical.xml',
  ];
  let checked = 0;
  for (const file of files) {
    const xml = readFixture(file);
    const sources = xml.split('<record xmlns="http://www.loc.gov/MARC21/slim">').slice(1);
    const parsed = parseMarcRecords(xml);
    assert.equal(parsed.length, sources.length, file);
    sources.forEach((source, i) => {
      const inSource = [...source.matchAll(/<(controlfield|datafield)\b[^>]*?\btag="([^"]*)"/g)].map(
        (m) => `${m[1]}:${m[2]}`,
      );
      const kinds = inSource.map((s) => s.split(':')[0]);
      assert.equal(
        kinds.lastIndexOf('controlfield') < kinds.indexOf('datafield') ||
          !kinds.includes('datafield') ||
          !kinds.includes('controlfield'),
        true,
        `${file} #${i}: control fields first`,
      );
      const model = parsed[i];
      const inModel = [
        ...(model?.controlFields ?? []).map((f) => `controlfield:${f.tag}`),
        ...(model?.dataFields ?? []).map((f) => `datafield:${f.tag}`),
      ];
      assert.deepEqual(inModel, inSource, `${file} #${i}`);
      checked++;
    });
  }
  assert.equal(checked, 50 + 50 + 22 + 12 + 10 + 3);
});

test('round trip: parse → serialize → parse is lossless for all fixture records', () => {
  const files = [
    'sru-responses/records-1-to-50-of-122.xml',
    'sru-responses/records-51-to-100-of-122.xml',
    'sru-responses/records-101-to-122-of-122.xml',
    'sru-responses/records-12.xml',
    'use-cases/example-data-10-records.xml',
    'use-cases/linking-fields.xml',
    'use-cases/local-tags.xml',
    'use-cases/analytical.xml',
  ];
  for (const file of files) {
    for (const original of parseMarcRecords(readFixture(file))) {
      for (const pretty of [false, true]) {
        const xml = original.toXml({ pretty });
        const reparsed = parseMarcRecord(xml);
        assert.deepEqual(snapshot(reparsed), snapshot(original), file);
        assert.equal(reparsed.toXml({ pretty }), xml, 'serialization is stable');
      }
    }
  }
});

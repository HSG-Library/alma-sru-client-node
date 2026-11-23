import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeXml, MarcRecord, parseMarcRecord, serializeRecord } from '../../src/index.ts';

const sample = (): MarcRecord => {
  const record = new MarcRecord('00910nam a2200217uc 4500');
  record.addControlField('001', '991001145239705501');
  const field = record.addDataField('245', '0', '0');
  field.addSubField('a', 'Title & "more" <x>');
  field.addSubField('b', '');
  return record;
};

test('serializeRecord: compact output', () => {
  assert.equal(
    serializeRecord(sample()),
    '<record xmlns="http://www.loc.gov/MARC21/slim">' +
      '<leader>00910nam a2200217uc 4500</leader>' +
      '<controlfield tag="001">991001145239705501</controlfield>' +
      '<datafield tag="245" ind1="0" ind2="0">' +
      '<subfield code="a">Title &amp; &quot;more&quot; &lt;x&gt;</subfield>' +
      '<subfield code="b"></subfield>' +
      '</datafield></record>',
  );
});

test('serializeRecord: pretty output indents elements, text stays untouched', () => {
  assert.equal(
    sample().toXml({ pretty: true }),
    [
      '<record xmlns="http://www.loc.gov/MARC21/slim">',
      '  <leader>00910nam a2200217uc 4500</leader>',
      '  <controlfield tag="001">991001145239705501</controlfield>',
      '  <datafield tag="245" ind1="0" ind2="0">',
      '    <subfield code="a">Title &amp; &quot;more&quot; &lt;x&gt;</subfield>',
      '    <subfield code="b"></subfield>',
      '  </datafield>',
      '</record>',
    ].join('\n'),
  );
});

test('toString equals toXml(); a record without leader omits the element', () => {
  const record = new MarcRecord();
  record.addControlField('001', '1');
  assert.equal(String(record), record.toXml());
  assert.ok(!record.toXml().includes('<leader>'));
});

test('escapeXml escapes & < > " and CR exactly once per call', () => {
  assert.equal(escapeXml('a & b < c > d " e \r f'), 'a &amp; b &lt; c &gt; d &quot; e &#13; f');
  assert.equal(escapeXml('&amp;'), '&amp;amp;'); // escaping is not idempotent by design: model text is plain
  assert.equal(escapeXml('plain'), 'plain');
});

test('whitespace, newlines, CR and unicode round-trip through serialize/parse', () => {
  const record = new MarcRecord();
  const field = record.addDataField('500');
  const texts = [
    '  leading and trailing  ',
    'line1\nline2',
    'cr\rhere',
    'Führung 😀 日本語',
    ' ',
    '&amp; literal',
    "it's",
  ];
  for (const [i, text] of texts.entries()) {
    field.addSubField(String(i), text);
  }
  for (const pretty of [false, true]) {
    const parsed = parseMarcRecord(record.toXml({ pretty }));
    assert.deepEqual(
      parsed.dataFields[0]?.subFields.map((s) => s.text),
      texts,
    );
  }
});

test('indicators and tags are escaped in attributes', () => {
  const record = new MarcRecord();
  record.addDataField('A"V<', '&', '"').addSubField('a', 'x');
  const parsed = parseMarcRecord(record.toXml());
  assert.deepEqual(
    [parsed.dataFields[0]?.tag, parsed.dataFields[0]?.ind1, parsed.dataFields[0]?.ind2],
    ['A"V<', '&', '"'],
  );
});

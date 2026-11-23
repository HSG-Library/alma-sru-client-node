import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExplainResponse } from '../../src/generator/explain.ts';
import { SruDiagnosticError } from '../../src/index.ts';
import { readFixture } from '../helpers/fixtures.ts';

const explain = (indexes: string): string =>
  `<explainResponse xmlns="http://www.loc.gov/zing/srw/"><record><recordData><explain xmlns="http://explain.z3950.org/dtd/2.0/" xmlns:ns="http://explain.z3950.org/dtd/2.1/"><indexInfo>${indexes}</indexInfo></explain></recordData></record></explainResponse>`;

test('the HSG explain fixture yields 452 indexes in document order', () => {
  const metas = parseExplainResponse(readFixture('explain/hsg-explain.xml'));
  assert.equal(metas.length, 452);
  assert.deepEqual(metas[0], {
    title: 'Accompanying Material',
    name: 'accompanying_material',
    set: 'alma',
    sortable: false,
    emptyTerm: true,
    relations: ['all', '='],
  });
  assert.equal(metas.filter((m) => m.sortable).length, 3);
  assert.deepEqual(new Set(metas.map((m) => m.set)), new Set(['alma', 'norzig', 'rec']));
});

test('relations keep document order and decode XML entities (<> is "&lt;&gt;")', () => {
  const metas = parseExplainResponse(readFixture('explain/hsg-explain.xml'));
  const ai = metas.find((m) => m.name === 'ai_contribution');
  assert.deepEqual(ai?.relations, ['==', '<>', '=', 'all']);
  assert.equal(ai?.emptyTerm, true);
});

test('sort attribute makes an index sortable; unknown relations are ignored', () => {
  const [meta] = parseExplainResponse(
    explain(
      '<index sort="true"><ns:title>T</ns:title><map><name set="alma">t</name></map><configInfo><supports type="relation">all</supports><supports type="relation">within</supports><supports type="other">x</supports></configInfo></index>',
    ),
  );
  assert.deepEqual(meta, { title: 'T', name: 't', set: 'alma', sortable: true, emptyTerm: false, relations: ['all'] });
});

test('Java fallbacks: no-title, no-name, no-set; a single supports element works', () => {
  const [meta] = parseExplainResponse(
    explain('<index><configInfo><supports type="relation">=</supports></configInfo></index>'),
  );
  assert.deepEqual(meta, {
    title: 'no-title',
    name: 'no-name',
    set: 'no-set',
    sortable: false,
    emptyTerm: false,
    relations: ['='],
  });
});

test('a single index and an empty index list', () => {
  assert.equal(
    parseExplainResponse(explain('<index><ns:title>A</ns:title><map><name set="x">a</name></map></index>')).length,
    1,
  );
  assert.deepEqual(parseExplainResponse(explain('')), []);
});

test('diagnostic response and foreign XML are rejected', () => {
  assert.throws(() => parseExplainResponse(readFixture('use-cases/diagnostics.xml')), SruDiagnosticError);
  assert.throws(() => parseExplainResponse('<html/>'), /explainResponse/);
  assert.throws(() => parseExplainResponse(readFixture('sru-responses/records-1.xml')), /explainResponse/);
});

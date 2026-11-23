import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_RELATIONS, BoolOp, customIndex, defineIndex, RELATION_METHODS, Relation } from '../../src/index.ts';
import { inventoryNumber, mmsId, title } from '../helpers/indexes.ts';
import { captureWarnings } from '../helpers/logger.ts';

test('defineIndex exposes metadata and creates clauses', () => {
  assert.equal(title.title, 'Title');
  assert.equal(title.name, 'title');
  assert.equal(title.set, 'alma');
  assert.equal(title.sortable, true);
  assert.deepEqual(title.relations, ['all', '=', '==']);

  const clause = title.containsWords('rain');
  assert.equal(clause.index, title);
  assert.equal(clause.value, 'rain');
  assert.equal(clause.relation, Relation.CONTAINS_WORDS);
  assert.equal(clause.boolOp, BoolOp.NONE);
});

test('defineIndex has methods only for the supported relations', () => {
  assert.equal(typeof inventoryNumber.containsWords, 'function');
  assert.equal(typeof inventoryNumber.containsPhrase, 'function');
  assert.equal('greaterThan' in inventoryNumber, false);
  assert.equal('equalTo' in inventoryNumber, false);

  // compile-time: unsupported relations are type errors
  // @ts-expect-error inventoryNumber does not support `>`
  assert.equal(typeof inventoryNumber.greaterThan, 'undefined');
  // @ts-expect-error inventoryNumber does not support `==`
  assert.equal(typeof inventoryNumber.equalTo, 'undefined');

  assert.equal(inventoryNumber.isRelationSupported(Relation.CONTAINS_PHRASE), true);
  assert.equal(inventoryNumber.isRelationSupported(Relation.GREATER_THAN), false);
});

test('every relation has a method name and maps to its relation', () => {
  const index = customIndex('alma', 'x');
  for (const relation of ALL_RELATIONS) {
    const method = RELATION_METHODS[relation];
    assert.equal(index[method]('v').relation, relation);
  }
  assert.deepEqual(Object.keys(RELATION_METHODS).sort(), [...ALL_RELATIONS].sort());
});

test('defineIndex result and relations are frozen', () => {
  assert.throws(() => {
    (title as { name: string }).name = 'other';
  }, TypeError);
  assert.throws(() => {
    (title.relations as string[]).push('<');
  }, TypeError);
});

test('defineIndex does not share state with the meta it was created from', () => {
  const relations: ('all' | '=')[] = ['all'];
  const index = defineIndex({ title: 'T', name: 'n', set: 's', sortable: false, emptyTerm: true, relations });
  relations.push('=');
  assert.deepEqual(index.relations, ['all']);
});

test('blank value on an index without emptyTerm warns (parity), clause is still created', () => {
  const { result, warnings } = captureWarnings(() => mmsId.equalTo('  '));
  assert.equal(result.value, '  ');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /MMS ID.*does not support empty terms/);
});

test('no warning for blank value when emptyTerm is supported, or for a real value', () => {
  assert.deepEqual(captureWarnings(() => title.containsWords('')).warnings, []);
  assert.deepEqual(captureWarnings(() => mmsId.equalTo('991')).warnings, []);
});

test('customIndex: all relations, defaults, options (U17)', () => {
  const nz = customIndex('alma', 'other_system_number');
  assert.equal(nz.title, 'other_system_number');
  assert.equal(nz.sortable, false);
  assert.equal(nz.emptyTerm, true);
  assert.deepEqual([...nz.relations].sort(), [...ALL_RELATIONS].sort());
  assert.equal(nz.equalTo('1').toCql(), 'alma.other_system_number == "1"');
  assert.equal(nz.notEqualTo('1').toCql(), 'alma.other_system_number <> "1"');
  assert.equal(nz.lessThanOrEqual('1').toCql(), 'alma.other_system_number <= "1"');

  const sortable = customIndex('norzig', 'title', { title: 'Title (NZ)', sortable: true, emptyTerm: false });
  assert.equal(sortable.title, 'Title (NZ)');
  assert.equal(sortable.set, 'norzig');
  assert.equal(sortable.sortable, true);
  assert.equal(captureWarnings(() => sortable.equalTo('')).warnings.length, 1);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_RELATIONS, Relation, relationFromOperator } from '../../src/index.ts';

test('Relation values are the CQL operators', () => {
  assert.deepEqual(
    { ...Relation },
    {
      CONTAINS_WORDS: 'all',
      CONTAINS_PHRASE: '=',
      LESS_THAN: '<',
      GREATER_THAN: '>',
      LESS_THAN_OR_EQUAL: '<=',
      GREATER_THAN_OR_EQUAL: '>=',
      EQUAL_TO: '==',
      NOT_EQUAL_TO: '<>',
    },
  );
  assert.deepEqual([...ALL_RELATIONS].sort(), Object.values(Relation).sort());
});

test('relationFromOperator maps every operator and rejects unknown ones', () => {
  for (const relation of Object.values(Relation)) {
    assert.equal(relationFromOperator(relation), relation);
  }
  assert.equal(relationFromOperator('~'), undefined);
  assert.equal(relationFromOperator(''), undefined);
  assert.equal(relationFromOperator('CONTAINS_WORDS'), undefined);
});

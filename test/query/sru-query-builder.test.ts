import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoolOp, Sort, SruQueryBuilder } from '../../src/index.ts';
import { inventoryDate, inventoryNumber, mmsId, otherSystemNumber, title } from '../helpers/indexes.ts';
import { captureWarnings } from '../helpers/logger.ts';

// Ported from Java SruQueryBuilderTest. The Java strings were URL-encoded; the TS query is raw CQL (plan B2),
// the encoded form is asserted separately.
test('testQueryBuilder', () => {
  const query = SruQueryBuilder.create(inventoryNumber.containsPhrase('MN'))
    .and(inventoryDate.greaterThan('2020-10-12'))
    .and(inventoryDate.lessThan('2020-10-14'))
    .or(mmsId.equalTo('9953760105506'))
    .or(title.containsWords('rain'))
    .sort(title, Sort.ASCENDING)
    .build();

  const expected =
    'alma.inventoryNumber = "MN" AND alma.inventoryDate > "2020-10-12" AND alma.inventoryDate < "2020-10-14" OR alma.mms_id == "9953760105506" OR alma.title all "rain" sortBy title/sort.ascending';
  assert.equal(query.cql, expected);

  const javaEncoded =
    'alma.inventoryNumber%20%3D%20%22MN%22%20AND%20alma.inventoryDate%20%3E%20%222020-10-12%22%20AND%20alma.inventoryDate%20%3C%20%222020-10-14%22%20OR%20alma.mms_id%20%3D%3D%20%229953760105506%22%20OR%20alma.title%20all%20%22rain%22%20sortBy%20title%2Fsort.ascending';
  assert.equal(encodeURIComponent(query.cql), javaEncoded);
});

test('testQueryBuildLoop (U2: empty builder, first clause loses its operator)', () => {
  const builder = SruQueryBuilder.create();
  for (const number of ['1', '2', '3', '4', '5']) {
    builder.or(otherSystemNumber.equalTo(number));
  }
  const query = builder.build();

  const expected =
    'alma.other_system_number == "1" OR alma.other_system_number == "2" OR alma.other_system_number == "3" OR alma.other_system_number == "4" OR alma.other_system_number == "5"';
  assert.equal(query.cql, expected);

  const javaEncoded =
    'alma.other_system_number%20%3D%3D%20%221%22%20OR%20alma.other_system_number%20%3D%3D%20%222%22%20OR%20alma.other_system_number%20%3D%3D%20%223%22%20OR%20alma.other_system_number%20%3D%3D%20%224%22%20OR%20alma.other_system_number%20%3D%3D%20%225%22';
  assert.equal(encodeURIComponent(query.cql), javaEncoded);
});

test('U3: clauses can be added conditionally after create(clause)', () => {
  const build = (id: string): string => {
    const builder = SruQueryBuilder.create(otherSystemNumber.equalTo(id));
    if (/^[0-9]+$/.test(id)) {
      builder.or(mmsId.equalTo(id));
    }
    return builder.build().cql;
  };
  assert.equal(build('991'), 'alma.other_system_number == "991" OR alma.mms_id == "991"');
  assert.equal(build('(EXLNZ)991'), 'alma.other_system_number == "(EXLNZ)991"');
});

test('and() as first clause also loses its operator', () => {
  const query = SruQueryBuilder.create().and(title.containsWords('a')).and(title.containsWords('b')).build();
  assert.equal(query.cql, 'alma.title all "a" AND alma.title all "b"');
});

test('add() keeps the operator the clause already carries', () => {
  const query = SruQueryBuilder.create(title.containsWords('a')).add(title.containsWords('b').with(BoolOp.OR)).build();
  assert.equal(query.cql, 'alma.title all "a" OR alma.title all "b"');
});

test('B10: build() is pure and repeatable', () => {
  const builder = SruQueryBuilder.create().or(title.containsWords('a'));
  const first = builder.build().cql;
  assert.equal(builder.build().cql, first);

  // the first clause lost its operator in the output only; adding more still works
  builder.or(title.containsWords('b'));
  assert.equal(builder.build().cql, 'alma.title all "a" OR alma.title all "b"');
  assert.equal(first, 'alma.title all "a"');
});

test('an empty builder builds an empty query', () => {
  assert.equal(SruQueryBuilder.create().build().cql, '');
});

test('sort: direction, last call wins, descending', () => {
  const query = SruQueryBuilder.create(title.containsWords('a'))
    .sort(title, Sort.ASCENDING)
    .sort(title, Sort.DESCENDING)
    .build();
  assert.equal(query.cql, 'alma.title all "a" sortBy title/sort.descending');
});

test('sort on a non-sortable index warns and is ignored', () => {
  const { result, warnings } = captureWarnings(() =>
    SruQueryBuilder.create(title.containsWords('a')).sort(mmsId, Sort.ASCENDING).build(),
  );
  assert.equal(result.cql, 'alma.title all "a"');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /MMS ID.*not sortable/);
});

test('B8: quotes and backslashes in values are escaped in the built query', () => {
  const query = SruQueryBuilder.create(title.containsPhrase('say "hello"')).or(title.containsPhrase('a\\b')).build();
  assert.equal(query.cql, 'alma.title = "say \\"hello\\"" OR alma.title = "a\\\\b"');
});

test('a pre-quoted value is not quoted twice (parity)', () => {
  assert.equal(
    SruQueryBuilder.create(title.containsPhrase('"already quoted"')).build().cql,
    'alma.title = "already quoted"',
  );
});

test('U18: query.cql and toString() expose the built query', () => {
  const query = SruQueryBuilder.create(title.containsWords('rain')).build();
  assert.equal(String(query), 'alma.title all "rain"');
  assert.equal(`${query}`, query.cql);
});

test('Clause and SruQuery are immutable', () => {
  const clause = title.containsWords('a');
  const orClause = clause.with(BoolOp.OR);
  assert.equal(clause.boolOp, BoolOp.NONE);
  assert.equal(orClause.boolOp, BoolOp.OR);
  assert.equal(orClause.toCql(), ' OR alma.title all "a"');
  assert.throws(() => {
    (clause as { value: string }).value = 'b';
  }, TypeError);
  assert.throws(() => {
    (SruQueryBuilder.create().build() as { cql: string }).cql = 'x';
  }, TypeError);
});

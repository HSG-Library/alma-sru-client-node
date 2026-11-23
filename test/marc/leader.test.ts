import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEADER_LENGTH, Leader } from '../../src/index.ts';

// Ported from Java LeaderTest. Every character of the test leader is its own index, so a getter reads
// exactly the 0-based MARC position it documents. The Java version read the positions 08..23 one character
// too early (B15); expectations below follow the MARC 21 standard.
const TEST_LEADER = 'abcdefghijklmnopqrstuvwx'; // length: 24
const leader = new Leader(TEST_LEADER);

test('leader length constant', () => {
  assert.equal(LEADER_LENGTH, 24);
  assert.equal(TEST_LEADER.length, 24);
});

test('record length (00-04)', () => assert.equal(leader.recordLength, 'abcde'));
test('record status (05)', () => assert.equal(leader.recordStatus, 'f'));
test('type of record (06)', () => assert.equal(leader.typeOfRecord, 'g'));
test('bibliographic level (07)', () => assert.equal(leader.bibliographicLevel, 'h'));
test('type of control (08), new in TS', () => assert.equal(leader.typeOfControl, 'i'));
test('character coding scheme (09)', () => assert.equal(leader.characterCodingScheme, 'j'));
test('indicator count (10)', () => assert.equal(leader.indicatorCount, 'k'));
test('subfield code count (11)', () => assert.equal(leader.subfieldCount, 'l'));
test('base address of data (12-16)', () => assert.equal(leader.baseAddressOfData, 'mnopq'));
test('encoding level (17)', () => assert.equal(leader.encodingLevel, 'r'));
test('descriptive cataloging form (18)', () => assert.equal(leader.descriptiveCatalogingForm, 's'));
test('multipart resource record level (19)', () => assert.equal(leader.multipartResourceRecordLevel, 't'));
test('length of the length-of-field portion (20)', () => assert.equal(leader.lengthOfTheLengthOfFieldPortion, 'u'));
test('length of the starting-character-position portion (21)', () =>
  assert.equal(leader.lengthOfTheStartingCharacterPositionPortion, 'v'));
test('length of the implementation-defined portion (22)', () =>
  assert.equal(leader.lengthOfTheImplementationDefinedPortion, 'w'));
test('undefined (23)', () => assert.equal(leader.undefinedPosition, 'x'));

test('raw and toString return the original string', () => {
  assert.equal(leader.raw, TEST_LEADER);
  assert.equal(String(leader), TEST_LEADER);
});

test('a leader that is too long is rejected', () => {
  assert.throws(() => new Leader('abcdefghijklmnopqrstuvwxyz'), RangeError);
});

test('a leader that is too short is rejected', () => {
  assert.throws(() => new Leader('acb'), RangeError);
});

test('an empty leader is rejected', () => {
  assert.throws(() => new Leader(''), RangeError);
});

test('B15: positions of a real leader (Alma record, MARC 21 standard)', () => {
  const real = new Leader('00910nam a2200217uc 4500');
  assert.equal(real.recordLength, '00910');
  assert.equal(real.recordStatus, 'n');
  assert.equal(real.typeOfRecord, 'a');
  assert.equal(real.bibliographicLevel, 'm');
  assert.equal(real.typeOfControl, ' ');
  assert.equal(real.characterCodingScheme, 'a');
  assert.equal(real.indicatorCount, '2');
  assert.equal(real.subfieldCount, '2');
  assert.equal(real.baseAddressOfData, '00217');
  assert.equal(real.encodingLevel, 'u');
  assert.equal(real.descriptiveCatalogingForm, 'c');
  assert.equal(real.multipartResourceRecordLevel, ' ');
  assert.equal(real.lengthOfTheLengthOfFieldPortion, '4');
  assert.equal(real.lengthOfTheStartingCharacterPositionPortion, '5');
  assert.equal(real.lengthOfTheImplementationDefinedPortion, '0');
  assert.equal(real.undefinedPosition, '0');
});

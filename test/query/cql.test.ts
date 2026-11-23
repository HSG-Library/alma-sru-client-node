import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoteTerm } from '../../src/index.ts';

test('quoteTerm wraps a plain value in double quotes', () => {
  assert.equal(quoteTerm('rain'), '"rain"');
  assert.equal(quoteTerm('two words'), '"two words"');
  assert.equal(quoteTerm(''), '""');
});

test('quoteTerm passes an already quoted value through (parity with Java)', () => {
  assert.equal(quoteTerm('"rain"'), '"rain"');
  assert.equal(quoteTerm('"two words"'), '"two words"');
});

test('B8: quoteTerm escapes " and \\ in unquoted values', () => {
  assert.equal(quoteTerm('say "hello"'), '"say \\"hello\\""');
  assert.equal(quoteTerm('back\\slash'), '"back\\\\slash"');
  assert.equal(quoteTerm('"unclosed'), '"\\"unclosed"');
  assert.equal(quoteTerm('unclosed"'), '"unclosed\\""');
  assert.equal(quoteTerm('"'), '"\\""');
});

test('quoteTerm leaves other special characters alone (URL encoding is not its job)', () => {
  assert.equal(quoteTerm('R&D 100% C++ Führung a/b'), '"R&D 100% C++ Führung a/b"');
});

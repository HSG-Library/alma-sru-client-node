import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VERSION } from '../../src/index.ts';

test('scaffold: core entry is importable', () => {
  assert.equal(typeof VERSION, 'string');
});

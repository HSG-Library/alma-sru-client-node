import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SruClientBuilder, SruQuery, silentLogger } from '../../src/index.ts';

// Live calls against the public HSG endpoint. Run with: ALMA_SRU_LIVE=1 npm test
const live = process.env.ALMA_SRU_LIVE === '1';
const HSG = 'https://slsp-hsg.alma.exlibrisgroup.com/view/sru/41SLSP_HSG';

test('live: count, single record and the double-encoded query', { skip: !live }, async () => {
  const client = SruClientBuilder.create(HSG, { logger: silentLogger });
  const count = await client.query(new SruQuery('alma.title all "steuer"')).getNumberOfRecords();
  assert.ok(count > 0);
  const record = await client.query(new SruQuery('alma.title all "steuer"')).getSingleRecord();
  assert.ok(record?.getControlField('001'));
  // `%` must survive: single encoding would give a diagnostic (Phase 0)
  assert.ok((await client.query(new SruQuery('alma.title all "100%"')).getNumberOfRecords()) > 0);
});

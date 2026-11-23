import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapConcurrent, SruClientBuilder, SruQueryBuilder, silentLogger } from '../../src/index.ts';
import { cqlOf, fakeFetch, xmlResponse } from '../helpers/fake-fetch.ts';
import { readFixture } from '../helpers/fixtures.ts';
import { mmsId } from '../helpers/indexes.ts';

// U15: process many IDs concurrently (C1: three scripts used `.parallel()`).
test('U15: look up many MMS IDs with at most 4 requests in flight, results by ID', async () => {
  let inFlight = 0;
  let peak = 0;
  const f = fakeFetch(async () => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 3));
    inFlight--;
    return xmlResponse(readFixture('sru-responses/records-1.xml'));
  });
  const client = SruClientBuilder.create('http://localhost:9999/sru', { fetch: f.fetch, logger: silentLogger });
  const ids = Array.from({ length: 20 }, (_, i) => `99100000000000${String(i).padStart(4, '0')}`);

  const results = new Map<string, string | undefined>();
  await mapConcurrent(ids, 4, async (id, _index, signal) => {
    const query = SruQueryBuilder.create(mmsId.equalTo(id)).build();
    const record = await client.query(query).getSingleRecord({ signal });
    results.set(id, record?.getControlField('001')?.text);
  });

  assert.equal(results.size, 20);
  assert.ok(peak <= 4 && peak > 1, `peak concurrency was ${peak}`);
  assert.deepEqual(f.calls.map(cqlOf).sort(), ids.map((id) => `alma.mms_id == "${id}"`).sort());
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapConcurrent, silentLogger } from '../../src/index.ts';

const tick = (ms = 1) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('results keep input order even when tasks finish out of order', async () => {
  const result = await mapConcurrent([30, 1, 10], 3, async (ms, index) => {
    await tick(ms);
    return index;
  });
  assert.deepEqual(result, [0, 1, 2]);
});

test('at most `limit` tasks run at once, and all of them run', async () => {
  let running = 0;
  let peak = 0;
  const result = await mapConcurrent(
    Array.from({ length: 12 }, (_, i) => i),
    3,
    async (n) => {
      running++;
      peak = Math.max(peak, running);
      await tick(2);
      running--;
      return n * 2;
    },
  );
  assert.equal(peak, 3);
  assert.deepEqual(
    result,
    Array.from({ length: 12 }, (_, i) => i * 2),
  );
});

test('limit must be an integer >= 1', async () => {
  for (const limit of [0, -1, 1.5, Number.NaN]) {
    await assert.rejects(
      mapConcurrent([1], limit, (n) => n),
      RangeError,
    );
  }
});

test('empty input resolves to []; sync iterables and sync fn work', async () => {
  assert.deepEqual(await mapConcurrent([], 2, (n) => n), []);
  assert.deepEqual(await mapConcurrent(new Set([1, 2, 3]), 2, (n) => n + 1), [2, 3, 4]);
});

test('first error rejects, schedules no new work, aborts the signal of in-flight tasks', async () => {
  const started: number[] = [];
  let sawAbort = false;
  const boom = new Error('boom');
  await assert.rejects(
    mapConcurrent(
      [0, 1, 2, 3, 4, 5],
      2,
      async (n, _i, signal) => {
        started.push(n);
        if (n === 0) {
          await tick(1);
          throw boom;
        }
        await new Promise<void>((_, reject) =>
          signal.addEventListener('abort', () => {
            sawAbort = true;
            reject(signal.reason);
          }),
        );
      },
      { logger: silentLogger },
    ),
    boom,
  );
  await tick(5);
  assert.deepEqual(started, [0, 1]);
  assert.equal(sawAbort, true);
});

test('a late failure of an in-flight task does not cause an unhandled rejection', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    await assert.rejects(
      mapConcurrent(
        [0, 1],
        2,
        async (n) => {
          await tick(n === 0 ? 1 : 10);
          throw new Error(`fail ${n}`);
        },
        { logger: silentLogger },
      ),
      /fail 0/,
    );
    await tick(30);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.deepEqual(unhandled, []);
});

test('caller abort: rejects with the reason, starts no new work', async () => {
  const controller = new AbortController();
  const started: number[] = [];
  const promise = mapConcurrent(
    [0, 1, 2, 3],
    1,
    async (n, _i, signal) => {
      started.push(n);
      if (n === 0) {
        controller.abort(new Error('stop'));
      }
      await tick(2);
      return signal.aborted;
    },
    { signal: controller.signal },
  );
  await assert.rejects(promise, /stop/);
  await tick(10);
  assert.deepEqual(started, [0]);
});

test('already aborted signal rejects without calling fn', async () => {
  let calls = 0;
  await assert.rejects(
    mapConcurrent([1, 2], 2, () => calls++, { signal: AbortSignal.abort(new Error('early')) }),
    /early/,
  );
  assert.equal(calls, 0);
});

test('iterator that throws rejects', async () => {
  function* broken(): Generator<number> {
    yield 1;
    throw new Error('iter');
  }
  await assert.rejects(
    mapConcurrent(broken(), 1, async (n) => n),
    /iter/,
  );
});

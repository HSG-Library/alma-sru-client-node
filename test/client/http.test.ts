import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchText } from '../../src/client/http.ts';
import { SruHttpError, silentLogger } from '../../src/index.ts';
import { fakeFetch } from '../helpers/fake-fetch.ts';

const fast = { retryDelayMs: 1, logger: silentLogger };

test('returns the body of a 200', async () => {
  const f = fakeFetch(() => new Response('ok'));
  assert.equal(await fetchText('http://x/', { ...fast, fetch: f.fetch }), 'ok');
  assert.equal(f.calls.length, 1);
});

test('4xx other than 429 is not retried and carries status, url and body', async () => {
  const f = fakeFetch(() => new Response('nope', { status: 404 }));
  await assert.rejects(
    fetchText('http://x/', { ...fast, fetch: f.fetch }),
    (error) =>
      error instanceof SruHttpError && error.status === 404 && error.url === 'http://x/' && error.body === 'nope',
  );
  assert.equal(f.calls.length, 1);
});

test('5xx and 429 are retried, then succeed', async () => {
  const f = fakeFetch((_, call) =>
    call === 1
      ? new Response('', { status: 503 })
      : call === 2
        ? new Response('', { status: 429 })
        : new Response('fine'),
  );
  assert.equal(await fetchText('http://x/', { ...fast, fetch: f.fetch }), 'fine');
  assert.equal(f.calls.length, 3);
});

test('network errors are retried; after the last retry the error is thrown', async () => {
  const f = fakeFetch(() => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(fetchText('http://x/', { ...fast, retries: 2, fetch: f.fetch }), /fetch failed/);
  assert.equal(f.calls.length, 3);
});

test('retries: 0 switches retrying off; persistent 5xx ends as SruHttpError', async () => {
  const f = fakeFetch(() => new Response('', { status: 500 }));
  await assert.rejects(fetchText('http://x/', { ...fast, retries: 0, fetch: f.fetch }), SruHttpError);
  assert.equal(f.calls.length, 1);
  const g = fakeFetch(() => new Response('', { status: 500 }));
  await assert.rejects(fetchText('http://x/', { ...fast, retries: 2, fetch: g.fetch }), SruHttpError);
  assert.equal(g.calls.length, 3);
});

test('Retry-After (seconds) is honored', async () => {
  const f = fakeFetch((_, call) =>
    call === 1 ? new Response('', { status: 429, headers: { 'retry-after': '0.05' } }) : new Response('ok'),
  );
  const started = Date.now();
  await fetchText('http://x/', { ...fast, fetch: f.fetch });
  assert.ok(Date.now() - started >= 40);
});

test('timeout applies per attempt and is retried', async () => {
  const f = fakeFetch((_, call) => (call === 1 ? new Promise<Response>(() => {}) : new Response('late but fine')));
  assert.equal(await fetchText('http://x/', { ...fast, timeoutMs: 20, fetch: f.fetch }), 'late but fine');
  assert.equal(f.calls.length, 2);
});

test('timeout on every attempt ends with a TimeoutError', async () => {
  const f = fakeFetch(() => new Promise<Response>(() => {}));
  await assert.rejects(fetchText('http://x/', { ...fast, timeoutMs: 10, retries: 1, fetch: f.fetch }), {
    name: 'TimeoutError',
  });
  assert.equal(f.calls.length, 2);
});

test('abort: in-flight request rejects with the reason and is not retried', async () => {
  const f = fakeFetch(() => new Promise<Response>(() => {}));
  const controller = new AbortController();
  const promise = fetchText('http://x/', { ...fast, fetch: f.fetch }, controller.signal);
  controller.abort(new Error('cancelled'));
  await assert.rejects(promise, /cancelled/);
  assert.equal(f.calls.length, 1);
});

test('abort interrupts the backoff sleep', async () => {
  const f = fakeFetch(() => new Response('', { status: 503 }));
  const controller = new AbortController();
  const promise = fetchText('http://x/', {
    fetch: f.fetch,
    logger: silentLogger,
    retryDelayMs: 60_000,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(new Error('stop')), 20);
  const started = Date.now();
  await assert.rejects(promise, /stop/);
  assert.ok(Date.now() - started < 5000);
  assert.equal(f.calls.length, 1);
});

test('an already aborted signal makes no request', async () => {
  const f = fakeFetch(() => new Response('x'));
  await assert.rejects(
    fetchText('http://x/', { fetch: f.fetch, signal: AbortSignal.abort(new Error('early')) }),
    /early/,
  );
  assert.equal(f.calls.length, 0);
});

test('body is decoded as UTF-8', async () => {
  const f = fakeFetch(() => new Response(new TextEncoder().encode('Führung – 日本')));
  assert.equal(await fetchText('http://x/', { ...fast, fetch: f.fetch }), 'Führung – 日本');
});

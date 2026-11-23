import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { SruClientBuilder, SruHttpError, SruQuery, silentLogger } from '../../src/index.ts';
import { readFixture } from '../helpers/fixtures.ts';

const PAGES: Record<string, string> = {
  '1': 'records-1-to-50-of-122.xml',
  '51': 'records-51-to-100-of-122.xml',
  '101': 'records-101-to-122-of-122.xml',
};

let server: Server;
let base: string;
const requests: string[] = [];
let failFirst = 0;

before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    requests.push(req.url ?? '');
    if (url.pathname === '/missing') {
      res.writeHead(404).end('nothing here');
      return;
    }
    if (failFirst > 0) {
      failFirst--;
      res.writeHead(503, { 'retry-after': '0' }).end();
      return;
    }
    const page = PAGES[url.searchParams.get('startRecord') ?? ''];
    res
      .writeHead(200, { 'content-type': 'text/xml; charset=utf-8' })
      .end(readFixture(`sru-responses/${page ?? 'records-151-to-end-of-122.xml'}`));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/sru`;
});

after(() => {
  server.close();
});

test('integration (real fetch, local node:http): paging through 122 records, UTF-8 intact', async () => {
  requests.length = 0;
  const client = SruClientBuilder.create(base, { logger: silentLogger }).query(new SruQuery('alma.title all "100%"'));
  const titles: string[] = [];
  for await (const record of client.getAllRecords()) {
    titles.push(
      record
        .findDataFields('245')[0]
        ?.subFields.map((s) => s.text)
        .join(' ') ?? '',
    );
  }
  assert.equal(titles.length, 122);
  assert.equal(requests.length, 3);
  assert.match(requests[0] ?? '', /query=alma\.title%2520all%2520%2522100%2525%2522&/);
  assert.ok(
    titles.some((t) => /\P{ASCII}/u.test(t)),
    'fixture contains non-ASCII text',
  );
});

test('integration: retries a 503 and then succeeds', async () => {
  failFirst = 1;
  const count = await SruClientBuilder.create(base, { logger: silentLogger, retryDelayMs: 1 }).query('x').getRecords();
  assert.equal(count.length, 50);
});

test('integration: 404 gives SruHttpError with the body', async () => {
  await assert.rejects(
    SruClientBuilder.create(`${base.replace('/sru', '/missing')}`, { logger: silentLogger })
      .query('x')
      .getRecords(),
    (error) => error instanceof SruHttpError && error.status === 404 && error.body === 'nothing here',
  );
});

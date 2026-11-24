import { type FetchLike, SruClientBuilder, silentLogger } from '../../src/index.ts';

/** A client on a fake fetch: silent, no retries, so failures show up immediately. */
export function testClient(fetch: FetchLike, base = 'http://localhost:9999/sru'): SruClientBuilder {
  return SruClientBuilder.create(base, { fetch, logger: silentLogger, retries: 0 });
}

import type { FetchLike } from '../../src/index.ts';

export type Responder = (url: URL, call: number) => Response | Promise<Response>;

export interface FakeFetch {
  fetch: FetchLike;
  /** Requested URLs, in order. */
  calls: string[];
}

export function xmlResponse(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/xml' }, ...init });
}

/** A `fetch` that answers with `responder` and records every URL. Rejects when the request signal aborts. */
export function fakeFetch(responder: Responder): FakeFetch {
  const calls: string[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push(url);
    init?.signal?.throwIfAborted();
    const pending = Promise.resolve(responder(new URL(url), calls.length));
    if (init?.signal === undefined) {
      return pending;
    }
    const signal = init.signal;
    return Promise.race([
      pending,
      new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
    ]);
  };
  return { fetch, calls };
}

/** Decodes the double-encoded `query` parameter of a request URL back to CQL. */
export function cqlOf(url: string): string {
  const raw = /[?&]query=([^&]*)/.exec(url)?.[1] ?? '';
  return decodeURIComponent(decodeURIComponent(raw));
}

/** A synthetic Alma server: `total` hits, honors startRecord/maximumRecords and the 10000 cap (diagnostic 200835). */
export function almaLike(total: number, paging200835: string): Responder {
  return (url) => {
    const start = Number(url.searchParams.get('startRecord'));
    const max = Number(url.searchParams.get('maximumRecords'));
    if (start + max - 1 > 10_000) {
      return xmlResponse(paging200835);
    }
    const count = Math.max(0, Math.min(max, total - start + 1));
    let records = '';
    for (let n = start; n < start + count; n++) {
      records += `<record><recordData><record xmlns="http://www.loc.gov/MARC21/slim"><controlfield tag="001">${n}</controlfield></record></recordData></record>`;
    }
    const next =
      count > 0 && start + count - 1 < total ? `<nextRecordPosition>${start + count}</nextRecordPosition>` : '';
    return xmlResponse(
      `<searchRetrieveResponse xmlns="http://www.loc.gov/zing/srw/"><version>1.2</version><numberOfRecords>${total}</numberOfRecords><records>${records}</records>${next}</searchRetrieveResponse>`,
    );
  };
}

/** `startRecord` and `maximumRecords` of a recorded request URL. */
export function pagesOf(calls: string[]): [number, number][] {
  return calls.map((c) => {
    const u = new URL(c);
    return [Number(u.searchParams.get('startRecord')), Number(u.searchParams.get('maximumRecords'))];
  });
}

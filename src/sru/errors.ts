import type { Diagnostic } from './response.ts';

/** Non-2xx HTTP response (after retries, where they apply). */
export class SruHttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly body: string;

  constructor(status: number, url: string, body: string) {
    super(`SRU request failed with HTTP ${status}: ${url}`);
    this.name = 'SruHttpError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

/** Alma answers errors with HTTP 200 and a `diagnostics` element (B5). */
export class SruDiagnosticError extends Error {
  readonly url: string | undefined;
  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[], url?: string) {
    const text = diagnostics.map((d) => `${d.uri}: ${d.message}${d.details ? ` (${d.details})` : ''}`).join('; ');
    super(`SRU diagnostic: ${text}`);
    this.name = 'SruDiagnosticError';
    this.url = url;
    this.diagnostics = diagnostics;
  }
}

/** The result set is larger than what Alma lets you page through (diagnostic 200835). */
export class SruPagingLimitError extends SruDiagnosticError {
  readonly limit: number;
  readonly numberOfRecords: number | undefined;

  constructor(
    limit: number,
    options: { numberOfRecords?: number; diagnostics?: readonly Diagnostic[]; url?: string } = {},
  ) {
    super(options.diagnostics ?? [], options.url);
    this.name = 'SruPagingLimitError';
    this.limit = limit;
    this.numberOfRecords = options.numberOfRecords;
    this.message =
      `Alma only returns the first ${limit} records of a result set` +
      (options.numberOfRecords === undefined ? '' : ` (this query has ${options.numberOfRecords})`) +
      '. Split the query (e.g. by publication date ranges) or pass { allowPartial: true }.';
  }
}

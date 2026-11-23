import type { MarcRecord } from '../marc/marc-record.ts';
import type { SruQuery } from '../query/sru-query.ts';
import { SruPagingLimitError } from '../sru/errors.ts';
import { MAX_PAGE_SIZE, PAGING_LIMIT, RecordSchema, type Version } from '../sru/params.ts';
import { assertNoDiagnostics, parseSearchResponse, type SearchResponse } from '../sru/response.ts';
import { buildExplainUrl, buildSearchUrl } from '../sru/url.ts';
import { getDefaultLogger, type Logger } from '../util/logger.ts';
import { fetchText, type HttpOptions } from './http.ts';

export interface SruClientOptions extends HttpOptions {
  version?: Version;
}

export interface CallOptions {
  signal?: AbortSignal;
}

export interface PagingOptions extends CallOptions {
  /** Iterate up to Alma's 10000-record cap instead of throwing when the result set is larger. */
  allowPartial?: boolean;
}

/** One page of a paged result: `startRecord + records.length - 1` of `numberOfRecords` are done. */
export interface SruPage {
  startRecord: number;
  numberOfRecords: number;
  records: MarcRecord[];
}

export class SruClientBuilder {
  readonly #base: string;
  readonly #options: SruClientOptions;

  private constructor(base: string, options: SruClientOptions) {
    this.#base = base;
    this.#options = { ...options };
  }

  static create(base: string, options: SruClientOptions = {}): SruClientBuilder {
    return new SruClientBuilder(base, options);
  }

  version(version: Version): this {
    this.#options.version = version;
    return this;
  }

  query(query: SruQuery | string): SruQueryClient {
    return new SruQueryClient(this.#base, query, { ...this.#options });
  }

  /** The raw explain response (XML); parsing it is the generator's job. */
  explain(callOptions: CallOptions = {}): Promise<string> {
    return fetchText(buildExplainUrl(this.#base, this.#options.version), this.#options, callOptions.signal);
  }
}

export class SruQueryClient {
  readonly #base: string;
  readonly #query: SruQuery | string;
  readonly #options: SruClientOptions;
  #startRecord = 1;
  #maximumRecords = MAX_PAGE_SIZE;
  #recordSchema: RecordSchema = RecordSchema.MARCXML;

  constructor(base: string, query: SruQuery | string, options: SruClientOptions) {
    this.#base = base;
    this.#query = query;
    this.#options = options;
  }

  startRecord(startRecord: number): this {
    this.#startRecord = startRecord;
    return this;
  }

  maximumRecords(maximumRecords: number): this {
    this.#maximumRecords = maximumRecords;
    return this;
  }

  recordSchema(recordSchema: RecordSchema): this {
    this.#recordSchema = recordSchema;
    return this;
  }

  get #logger(): Logger {
    return this.#options.logger ?? getDefaultLogger();
  }

  #url(startRecord: number, maximumRecords: number): string {
    const options = { startRecord, maximumRecords, recordSchema: this.#recordSchema, logger: this.#logger };
    return buildSearchUrl(
      this.#base,
      this.#query,
      this.#options.version === undefined ? options : { ...options, version: this.#options.version },
    );
  }

  /** The URL of the page selected by `startRecord` / `maximumRecords`. */
  getSruUrl(): URL {
    return new URL(this.#url(this.#startRecord, this.#maximumRecords));
  }

  /** Raw response XML of the selected page. Diagnostics are not checked here. */
  getXmlResponse(options: CallOptions = {}): Promise<string> {
    return fetchText(this.#url(this.#startRecord, this.#maximumRecords), this.#options, options.signal);
  }

  async #fetchPage(
    startRecord: number,
    maximumRecords: number,
    signal: AbortSignal | undefined,
  ): Promise<SearchResponse> {
    const url = this.#url(startRecord, maximumRecords);
    const xml = await fetchText(url, this.#options, signal);
    const response = parseSearchResponse(xml, { recordSchema: this.#recordSchema });
    assertNoDiagnostics(response, url);
    return response;
  }

  /** Total hit count; a count-only request (`maximumRecords=0`). */
  async getNumberOfRecords(options: CallOptions = {}): Promise<number> {
    return (await this.#fetchPage(1, 0, options.signal)).numberOfRecords;
  }

  async getSingleRecord(options: CallOptions = {}): Promise<MarcRecord | undefined> {
    return (await this.#fetchPage(this.#startRecord, 1, options.signal)).records[0];
  }

  /** One page, as selected by `startRecord` / `maximumRecords`. */
  async getRecords(options: CallOptions = {}): Promise<MarcRecord[]> {
    return (await this.#fetchPage(this.#startRecord, this.#maximumRecords, options.signal)).records;
  }

  /** All pages (50 records each), fetched lazily. Throws `SruPagingLimitError` before the first yield if Alma cannot deliver everything. */
  async *getAllPages(options: PagingOptions = {}): AsyncGenerator<SruPage, void, undefined> {
    const allowPartial = options.allowPartial ?? false;
    let start = this.#startRecord;
    let first = true;
    for (;;) {
      if (start > PAGING_LIMIT && allowPartial) {
        return;
      }
      const size = start <= PAGING_LIMIT ? Math.min(MAX_PAGE_SIZE, PAGING_LIMIT - start + 1) : MAX_PAGE_SIZE;
      const response = await this.#fetchPage(start, size, options.signal);
      if (first) {
        first = false;
        if (response.numberOfRecords > PAGING_LIMIT) {
          if (!allowPartial) {
            throw new SruPagingLimitError(PAGING_LIMIT, { numberOfRecords: response.numberOfRecords });
          }
          this.#logger.warn(
            `Result set has ${response.numberOfRecords} records; only the first ${PAGING_LIMIT} can be retrieved`,
          );
        }
      }
      if (response.records.length === 0) {
        return;
      }
      yield { startRecord: start, numberOfRecords: response.numberOfRecords, records: response.records };
      const next = response.nextRecordPosition;
      if (next === undefined || next <= start || next > response.numberOfRecords) {
        return;
      }
      start = next;
    }
  }

  async *getAllRecords(options: PagingOptions = {}): AsyncGenerator<MarcRecord, void, undefined> {
    for await (const page of this.getAllPages(options)) {
      yield* page.records;
    }
  }
}

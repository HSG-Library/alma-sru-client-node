import { SruQuery } from '../query/sru-query.ts';
import { getDefaultLogger, type Logger } from '../util/logger.ts';
import { MAX_PAGE_SIZE, Operation, RecordSchema, Version } from './params.ts';

export interface SearchUrlOptions {
  /** First record to return, ≥ 1. Default 1. */
  startRecord?: number;
  /** Page size, clamped to 0..50 (0 = count only). Default 50. */
  maximumRecords?: number;
  recordSchema?: RecordSchema;
  version?: Version;
  logger?: Logger;
}

function withParams(base: string, params: readonly (readonly [string, string])[]): string {
  const separator = base.includes('?') ? (/[?&]$/.test(base) ? '' : '&') : '?';
  return base + separator + params.map(([key, value]) => `${key}=${value}`).join('&');
}

/**
 * Builds a searchRetrieve URL by hand (no `URLSearchParams`). The CQL is encoded **twice**, because Alma decodes it
 * twice (plan B2, Phase 0: single encoding corrupts `%`); every other parameter is encoded once.
 */
export function buildSearchUrl(base: string, query: SruQuery | string, options: SearchUrlOptions = {}): string {
  const cql = query instanceof SruQuery ? query.cql : query;
  const startRecord = options.startRecord ?? 1;
  if (!Number.isInteger(startRecord) || startRecord < 1) {
    throw new RangeError(`startRecord must be an integer ≥ 1, got ${startRecord}`);
  }
  const requested = options.maximumRecords ?? MAX_PAGE_SIZE;
  if (!Number.isInteger(requested)) {
    throw new RangeError(`maximumRecords must be an integer, got ${requested}`);
  }
  const maximumRecords = Math.min(Math.max(requested, 0), MAX_PAGE_SIZE);
  if (maximumRecords !== requested) {
    (options.logger ?? getDefaultLogger()).warn(
      `maximumRecords ${requested} is out of range 0..${MAX_PAGE_SIZE}; using ${maximumRecords}`,
    );
  }
  const enc = encodeURIComponent;
  return withParams(base, [
    ['version', enc(options.version ?? Version.V1_2)],
    ['operation', enc(Operation.SEARCH_RETRIEVE)],
    ['query', enc(enc(cql))],
    ['startRecord', String(startRecord)],
    ['maximumRecords', String(maximumRecords)],
    ['recordSchema', enc(options.recordSchema ?? RecordSchema.MARCXML)],
  ]);
}

export function buildExplainUrl(base: string, version: Version = Version.V1_2): string {
  return withParams(base, [
    ['version', encodeURIComponent(version)],
    ['operation', encodeURIComponent(Operation.EXPLAIN)],
  ]);
}

import type { MarcRecord } from '../marc/marc-record.ts';
import { parseMarcRecords } from '../marc/parse.ts';
import { asArray, isXmlObject, parseXml, textOf, type XmlObject } from '../util/xml.ts';
import { SruDiagnosticError, SruPagingLimitError } from './errors.ts';
import { PAGING_LIMIT, RecordSchema } from './params.ts';

export interface Diagnostic {
  uri: string;
  message: string;
  details?: string;
}

export interface SearchResponse {
  /** `0` for diagnostic responses (they have no `numberOfRecords`). */
  numberOfRecords: number;
  nextRecordPosition?: number;
  records: MarcRecord[];
  diagnostics: Diagnostic[];
}

export interface ParseOptions {
  /** Records are only parsed for `marcxml` (default). */
  recordSchema?: RecordSchema;
}

const PAGING_LIMIT_DIAGNOSTIC = '200835';

function toInteger(node: unknown): number | undefined {
  const text = textOf(node).trim();
  return /^\d+$/.test(text) ? Number.parseInt(text, 10) : undefined;
}

function parseDiagnostics(node: unknown): Diagnostic[] {
  if (!isXmlObject(node)) {
    return [];
  }
  const diagnostics: Diagnostic[] = [];
  for (const entry of asArray(node.diagnostic)) {
    if (!isXmlObject(entry)) {
      continue;
    }
    const diagnostic: Diagnostic = { uri: textOf(entry.uri).trim(), message: textOf(entry.message).trim() };
    const details = textOf(entry.details).trim();
    if (details !== '') {
      diagnostic.details = details;
    }
    diagnostics.push(diagnostic);
  }
  return diagnostics;
}

/** Parses a searchRetrieve response. Diagnostics are returned, not thrown; see `assertNoDiagnostics`. */
export function parseSearchResponse(xml: string, options: ParseOptions = {}): SearchResponse {
  const root: XmlObject = parseXml(xml);
  const response = root.searchRetrieveResponse;
  if (!isXmlObject(response)) {
    throw new Error('Not an SRU searchRetrieveResponse');
  }
  const result: SearchResponse = {
    numberOfRecords: toInteger(response.numberOfRecords) ?? 0,
    records: [],
    diagnostics: parseDiagnostics(response.diagnostics),
  };
  const next = toInteger(response.nextRecordPosition);
  if (next !== undefined) {
    result.nextRecordPosition = next;
  }
  if ((options.recordSchema ?? RecordSchema.MARCXML) === RecordSchema.MARCXML) {
    result.records = parseMarcRecords(xml);
  }
  return result;
}

/** @throws SruPagingLimitError for diagnostic 200835, SruDiagnosticError for any other diagnostic. */
export function assertNoDiagnostics(response: SearchResponse, url?: string): void {
  if (response.diagnostics.length === 0) {
    return;
  }
  const isLimit = response.diagnostics.some(
    (d) => d.uri === PAGING_LIMIT_DIAGNOSTIC || d.uri.endsWith(`/${PAGING_LIMIT_DIAGNOSTIC}`),
  );
  if (isLimit) {
    throw new SruPagingLimitError(
      PAGING_LIMIT,
      url === undefined ? { diagnostics: response.diagnostics } : { diagnostics: response.diagnostics, url },
    );
  }
  throw new SruDiagnosticError(response.diagnostics, url);
}

export function parseSearchResponseOrThrow(xml: string, options: ParseOptions & { url?: string } = {}): SearchResponse {
  const response = parseSearchResponse(xml, options);
  assertNoDiagnostics(response, options.url);
  return response;
}

import type { CallOptions, SruClientBuilder } from '../client/sru-client.ts';
import { mmsId } from '../generated/idx.ts';
import type { MarcRecord } from '../marc/marc-record.ts';
import { SruQueryBuilder } from '../query/sru-query-builder.ts';
import { ExcelInputHelper } from './excel-input.ts';
import { ExcelOutputHelper } from './excel-output.ts';

/** Fetches the record with the given MMS ID, `undefined` if there is none (U1, U16). */
export function getRecordByMmsId(
  client: SruClientBuilder,
  id: string,
  options: CallOptions = {},
): Promise<MarcRecord | undefined> {
  return client.query(SruQueryBuilder.create(mmsId.equalTo(id)).build()).getSingleRecord(options);
}

/** Reads all MMS IDs (digits only) of one column of the first sheet (U12, U16). */
export function readMmsIdsFromExcel(path: string, column: string): Promise<string[]> {
  return new ExcelInputHelper(path).loadNumbersColumn(column);
}

/** Writes plain rows, or, for a map, rows with the key as bold lead column (U14, U16). Returns the file path. */
export function writeResultsToExcel(
  path: string,
  results: Iterable<readonly string[]> | ReadonlyMap<string, readonly string[]>,
): Promise<string> {
  const output = new ExcelOutputHelper(path);
  return isLeadMap(results) ? output.writeRowsWithLead(results) : output.writeRows(results);
}

function isLeadMap(
  results: Iterable<readonly string[]> | ReadonlyMap<string, readonly string[]>,
): results is ReadonlyMap<string, readonly string[]> {
  return results instanceof Map;
}

export const Operation = {
  SEARCH_RETRIEVE: 'searchRetrieve',
  EXPLAIN: 'explain',
} as const;

export type Operation = (typeof Operation)[keyof typeof Operation];

export const Version = {
  V1_2: '1.2',
} as const;

export type Version = (typeof Version)[keyof typeof Version];

export const RecordSchema = {
  MARCXML: 'marcxml',
  DC: 'dc',
  DCX: 'dcx',
  MODS: 'mods',
  UNIMARCXML: 'unimarcxml',
  KORMARCXML: 'kormarcxml',
  CNMARCXML: 'cnmarcxml',
  ISOHOLD: 'isohold',
} as const;

export type RecordSchema = (typeof RecordSchema)[keyof typeof RecordSchema];

/** Alma refuses `startRecord + maximumRecords - 1 > 10000` (diagnostic 200835). */
export const PAGING_LIMIT = 10_000;

/** Alma allows at most 50 records per page. */
export const MAX_PAGE_SIZE = 50;

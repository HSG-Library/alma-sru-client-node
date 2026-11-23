export const Sort = {
  ASCENDING: 'sort.ascending',
  DESCENDING: 'sort.descending',
} as const;

export type Sort = (typeof Sort)[keyof typeof Sort];

export const BoolOp = {
  AND: 'AND',
  OR: 'OR',
  NONE: 'NONE',
} as const;

export type BoolOp = (typeof BoolOp)[keyof typeof BoolOp];

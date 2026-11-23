export const Relation = {
  CONTAINS_WORDS: 'all',
  CONTAINS_PHRASE: '=',
  LESS_THAN: '<',
  GREATER_THAN: '>',
  LESS_THAN_OR_EQUAL: '<=',
  GREATER_THAN_OR_EQUAL: '>=',
  EQUAL_TO: '==',
  NOT_EQUAL_TO: '<>',
} as const;

export type Relation = (typeof Relation)[keyof typeof Relation];

/** All relations, as a tuple (so that `defineIndex` can derive the method set). */
export const ALL_RELATIONS = [
  Relation.CONTAINS_WORDS,
  Relation.CONTAINS_PHRASE,
  Relation.LESS_THAN,
  Relation.GREATER_THAN,
  Relation.LESS_THAN_OR_EQUAL,
  Relation.GREATER_THAN_OR_EQUAL,
  Relation.EQUAL_TO,
  Relation.NOT_EQUAL_TO,
] as const;

const OPERATORS: ReadonlySet<string> = new Set(ALL_RELATIONS);

/** Returns the relation for a CQL operator (as found in the SRU explain response), or `undefined`. */
export function relationFromOperator(operator: string): Relation | undefined {
  return OPERATORS.has(operator) ? (operator as Relation) : undefined;
}

export const VERSION = '0.0.0';

export { BoolOp } from './query/bool-op.ts';
export { Clause } from './query/clause.ts';
export { quoteTerm } from './query/cql.ts';
export { ALL_RELATIONS, Relation, relationFromOperator } from './query/relation.ts';
export { Sort } from './query/sort.ts';
export type { CustomIndexOptions, DefinedIndex, RelationMethods, SruIndex, SruIndexMeta } from './query/sru-index.ts';
export { customIndex, defineIndex, RELATION_METHODS } from './query/sru-index.ts';
export { SruQuery } from './query/sru-query.ts';
export { SruQueryBuilder } from './query/sru-query-builder.ts';
export type { Logger } from './util/logger.ts';
export { consoleLogger, getDefaultLogger, setDefaultLogger, silentLogger } from './util/logger.ts';

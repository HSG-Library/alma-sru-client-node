import { getDefaultLogger } from '../util/logger.ts';
import { Clause } from './clause.ts';
import { ALL_RELATIONS, Relation } from './relation.ts';

/** Describes an Alma SRU index. Instances are constant objects (`Idx.title`). */
export interface SruIndex {
  readonly title: string;
  readonly name: string;
  readonly set: string;
  readonly sortable: boolean;
  /** Whether the index accepts an empty term. */
  readonly emptyTerm: boolean;
  readonly relations: readonly Relation[];
  isRelationSupported(relation: Relation): boolean;
}

export interface SruIndexMeta<R extends readonly Relation[] = readonly Relation[]> {
  title: string;
  name: string;
  set: string;
  sortable: boolean;
  emptyTerm: boolean;
  relations: R;
}

/** Method name per relation (same names as the Java generator). */
export const RELATION_METHODS = {
  [Relation.CONTAINS_WORDS]: 'containsWords',
  [Relation.CONTAINS_PHRASE]: 'containsPhrase',
  [Relation.LESS_THAN]: 'lessThan',
  [Relation.GREATER_THAN]: 'greaterThan',
  [Relation.LESS_THAN_OR_EQUAL]: 'lessThanOrEqual',
  [Relation.GREATER_THAN_OR_EQUAL]: 'greaterThanOrEqual',
  [Relation.EQUAL_TO]: 'equalTo',
  [Relation.NOT_EQUAL_TO]: 'notEqualTo',
} as const;

/** Clause factory methods, one per supported relation only. */
export type RelationMethods<R extends Relation> = {
  [K in R as (typeof RELATION_METHODS)[K]]: (value: string) => Clause;
};

export type DefinedIndex<R extends readonly Relation[]> = SruIndex & RelationMethods<R[number]>;

/**
 * Creates an index from its metadata. The result has a clause method for each supported relation
 * (`equalTo`, `containsWords`, ...) and none for the others, so unsupported relations fail at compile time.
 */
export function defineIndex<const R extends readonly Relation[]>(meta: SruIndexMeta<R>): DefinedIndex<R> {
  const relations: readonly Relation[] = Object.freeze([...meta.relations]);
  const index: Record<string, unknown> = {
    title: meta.title,
    name: meta.name,
    set: meta.set,
    sortable: meta.sortable,
    emptyTerm: meta.emptyTerm,
    relations,
    isRelationSupported: (relation: Relation) => relations.includes(relation),
  };
  for (const relation of relations) {
    index[RELATION_METHODS[relation]] = (value: string): Clause => {
      if (!meta.emptyTerm && value.trim() === '') {
        getDefaultLogger().warn(`The index '${meta.title}' does not support empty terms.`);
      }
      return new Clause(index as unknown as SruIndex, value, relation);
    };
  }
  return Object.freeze(index) as unknown as DefinedIndex<R>;
}

export interface CustomIndexOptions {
  title?: string;
  /** Default `false`. */
  sortable?: boolean;
  /** Default `true` (no blank-value warning). */
  emptyTerm?: boolean;
}

/** An index that is not part of the generated list (other institution, NZ, new Alma index). All relations are available. */
export function customIndex(
  set: string,
  name: string,
  options: CustomIndexOptions = {},
): DefinedIndex<typeof ALL_RELATIONS> {
  return defineIndex({
    title: options.title ?? name,
    name,
    set,
    sortable: options.sortable ?? false,
    emptyTerm: options.emptyTerm ?? true,
    relations: ALL_RELATIONS,
  });
}

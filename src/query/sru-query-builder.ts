import { getDefaultLogger } from '../util/logger.ts';
import { BoolOp } from './bool-op.ts';
import type { Clause } from './clause.ts';
import type { Sort } from './sort.ts';
import type { SruIndex } from './sru-index.ts';
import { SruQuery } from './sru-query.ts';

export class SruQueryBuilder {
  readonly #clauses: Clause[] = [];
  #sortBy: { index: SruIndex; direction: Sort } | undefined;

  private constructor() {}

  /** Starts a builder, optionally with a first clause. Without a clause, the first `or`/`and` is added without operator. */
  static create(clause?: Clause): SruQueryBuilder {
    const builder = new SruQueryBuilder();
    if (clause) {
      builder.#clauses.push(clause);
    }
    return builder;
  }

  /** Adds the clause as it is (with the bool operator it already carries). */
  add(clause: Clause): this {
    this.#clauses.push(clause);
    return this;
  }

  or(clause: Clause): this {
    this.#clauses.push(clause.with(BoolOp.OR));
    return this;
  }

  and(clause: Clause): this {
    this.#clauses.push(clause.with(BoolOp.AND));
    return this;
  }

  /** Sorts by an index. Indexes that are not sortable are ignored with a warning. */
  sort(index: SruIndex, direction: Sort): this {
    if (!index.sortable) {
      getDefaultLogger().warn(`Index '${index.title}' is not sortable, ignore sort specification.`);
      return this;
    }
    this.#sortBy = { index, direction };
    return this;
  }

  /** Builds the query. Pure: does not change the builder, can be called repeatedly. */
  build(): SruQuery {
    const cql = this.#clauses.map((clause, i) => (i === 0 ? clause.with(BoolOp.NONE) : clause).toCql()).join('');
    const sortSpec = this.#sortBy ? ` sortBy ${this.#sortBy.index.name}/${this.#sortBy.direction}` : '';
    return new SruQuery(cql + sortSpec);
  }
}

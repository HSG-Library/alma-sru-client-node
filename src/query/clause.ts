import { BoolOp } from './bool-op.ts';
import { quoteTerm } from './cql.ts';
import type { Relation } from './relation.ts';
import type { SruIndex } from './sru-index.ts';

/** One `index relation "value"` clause, optionally prefixed with a boolean operator. Immutable. */
export class Clause {
  readonly index: SruIndex;
  readonly value: string;
  readonly relation: Relation;
  readonly boolOp: BoolOp;

  constructor(index: SruIndex, value: string, relation: Relation, boolOp: BoolOp = BoolOp.NONE) {
    this.index = index;
    this.value = value;
    this.relation = relation;
    this.boolOp = boolOp;
    Object.freeze(this);
  }

  /** Returns a copy with another boolean operator. */
  with(boolOp: BoolOp): Clause {
    return new Clause(this.index, this.value, this.relation, boolOp);
  }

  /** CQL of this clause; includes a leading ` AND ` / ` OR ` unless the operator is `NONE`. */
  toCql(): string {
    const clause = `${this.index.set}.${this.index.name} ${this.relation} ${quoteTerm(this.value)}`;
    return this.boolOp === BoolOp.NONE ? clause : ` ${this.boolOp} ${clause}`;
  }

  toString(): string {
    return this.toCql();
  }
}

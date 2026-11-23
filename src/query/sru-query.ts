/** A built query: raw (not URL-encoded) CQL. Encoding happens once, in `buildSearchUrl` (see plan B2). */
export class SruQuery {
  readonly cql: string;

  constructor(cql: string) {
    this.cql = cql;
    Object.freeze(this);
  }

  toString(): string {
    return this.cql;
  }
}

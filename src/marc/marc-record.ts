import { ControlField } from './control-field.ts';
import { DataField } from './data-field.ts';
import { LEADER_LENGTH, Leader } from './leader.ts';
import { type SerializeOptions, serializeRecord } from './serialize.ts';
import type { SubField } from './sub-field.ts';

export interface Indicators {
  ind1?: string | undefined;
  ind2?: string | undefined;
}

const SPACE = ' ';

/** Blank (undefined, `''`, whitespace) indicators mean a space, as in the Java library. */
function indicatorValue(value: string | undefined): string {
  return value === undefined || value.trim() === '' ? SPACE : value;
}

function removeFrom<T>(list: T[], item: T): void {
  const i = list.indexOf(item);
  if (i >= 0) {
    list.splice(i, 1);
  }
}

/** A MARC 21 bibliographic record. Mutable: fields can be removed, added and changed. */
export class MarcRecord {
  /** Raw leader string as found in the XML (may not be 24 characters, see `getLeader`). */
  leader: string | undefined;
  readonly #controlFields: ControlField[] = [];
  readonly #dataFields: DataField[] = [];

  constructor(leader?: string) {
    this.leader = leader;
  }

  /** Control fields in document order (live view). */
  get controlFields(): readonly ControlField[] {
    return this.#controlFields;
  }

  /** Data fields in document order (live view). */
  get dataFields(): readonly DataField[] {
    return this.#dataFields;
  }

  /** The parsed leader, or `undefined` if there is none or it is not exactly 24 characters. */
  getLeader(): Leader | undefined {
    return this.leader !== undefined && this.leader.length === LEADER_LENGTH ? new Leader(this.leader) : undefined;
  }

  /** First control field with this tag. */
  getControlField(tag: string): ControlField | undefined {
    return this.#controlFields.find((field) => field.tag === tag);
  }

  getAllDataFields(): DataField[] {
    return [...this.#dataFields];
  }

  /**
   * Data fields with this tag (any string, e.g. `'245'`, `'AVE'`).
   * Without `indicators` every indicator combination matches. With `indicators`, both indicators must match;
   * an omitted or blank one means a space.
   */
  findDataFields(tag: string, indicators?: Indicators): DataField[] {
    return this.#dataFields.filter((field) => field.tag === tag && matchesIndicators(field, indicators));
  }

  /** Subfields with this code in the data fields with this tag; indicators as in `findDataFields`. */
  findSubFields(tag: string, code: string, indicators?: Indicators): SubField[] {
    return this.findDataFields(tag, indicators).flatMap((field) => field.subFields.filter((s) => s.code === code));
  }

  /** Appends a control field. */
  addControlField(tag: string, text: string): ControlField {
    const field: ControlField = new ControlField(tag, text, this, () => removeFrom(this.#controlFields, field));
    this.#controlFields.push(field);
    return field;
  }

  /** Appends a data field. Indicators default to a space. */
  addDataField(tag: string, ind1: string = SPACE, ind2: string = SPACE): DataField {
    const field: DataField = new DataField(tag, ind1, ind2, this, () => removeFrom(this.#dataFields, field));
    this.#dataFields.push(field);
    return field;
  }

  /** MARCXML of this record (no XML declaration). */
  toXml(options?: SerializeOptions): string {
    return serializeRecord(this, options);
  }

  toString(): string {
    return this.toXml();
  }
}

function matchesIndicators(field: DataField, indicators: Indicators | undefined): boolean {
  if (indicators === undefined) {
    return true;
  }
  return field.ind1 === indicatorValue(indicators.ind1) && field.ind2 === indicatorValue(indicators.ind2);
}

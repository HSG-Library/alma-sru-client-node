import type { MarcRecord } from './marc-record.ts';
import { SubField } from './sub-field.ts';

export class DataField {
  readonly tag: string;
  readonly ind1: string;
  readonly ind2: string;
  readonly #subFields: SubField[] = [];
  #parent: MarcRecord | undefined;
  #detach: (() => void) | undefined;

  /** Use `MarcRecord.addDataField` instead of calling this directly. */
  constructor(tag: string, ind1: string, ind2: string, parent?: MarcRecord, detach?: () => void) {
    this.tag = tag;
    this.ind1 = ind1;
    this.ind2 = ind2;
    this.#parent = parent;
    this.#detach = detach;
  }

  /** The subfields in document order (live view: reflects `addSubField` / `SubField.remove`). */
  get subFields(): readonly SubField[] {
    return this.#subFields;
  }

  /** The record this field belongs to; `undefined` once removed. */
  get parent(): MarcRecord | undefined {
    return this.#parent;
  }

  /** First subfield with this code. */
  findSubField(code: string): SubField | undefined {
    return this.#subFields.find((subField) => subField.code === code);
  }

  /** Appends a subfield. */
  addSubField(code: string, text: string): SubField {
    const subField: SubField = new SubField(code, text, this, () => {
      const i = this.#subFields.indexOf(subField);
      if (i >= 0) {
        this.#subFields.splice(i, 1);
      }
    });
    this.#subFields.push(subField);
    return subField;
  }

  /** Removes this field (with its subfields) from the record. No-op if already removed. */
  remove(): void {
    this.#detach?.();
    this.#detach = undefined;
    this.#parent = undefined;
  }

  toString(): string {
    return `${this.tag} ${this.ind1}${this.ind2} ${this.#subFields.map(String).join(' ')}`;
  }
}

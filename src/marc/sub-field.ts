import type { DataField } from './data-field.ts';

export class SubField {
  readonly code: string;
  /** Plain (unescaped) text. Assign to change the value. */
  text: string;
  #parent: DataField | undefined;
  #detach: (() => void) | undefined;

  /** Use `DataField.addSubField` instead of calling this directly. */
  constructor(code: string, text: string, parent?: DataField, detach?: () => void) {
    this.code = code;
    this.text = text;
    this.#parent = parent;
    this.#detach = detach;
  }

  /** The data field this subfield belongs to; `undefined` once removed. */
  get parent(): DataField | undefined {
    return this.#parent;
  }

  /** Removes this subfield from its data field. No-op if already removed. */
  remove(): void {
    this.#detach?.();
    this.#detach = undefined;
    this.#parent = undefined;
  }

  toString(): string {
    return `$${this.code} ${this.text}`;
  }
}

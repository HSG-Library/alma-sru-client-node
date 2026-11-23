import type { MarcRecord } from './marc-record.ts';

export class ControlField {
  readonly tag: string;
  /** Plain (unescaped) text. Assign to change the value. */
  text: string;
  #parent: MarcRecord | undefined;
  #detach: (() => void) | undefined;

  /** Use `MarcRecord.addControlField` instead of calling this directly. */
  constructor(tag: string, text: string, parent?: MarcRecord, detach?: () => void) {
    this.tag = tag;
    this.text = text;
    this.#parent = parent;
    this.#detach = detach;
  }

  /** The record this field belongs to; `undefined` once removed. */
  get parent(): MarcRecord | undefined {
    return this.#parent;
  }

  /** Removes this field from its record. No-op if already removed. */
  remove(): void {
    this.#detach?.();
    this.#detach = undefined;
    this.#parent = undefined;
  }

  toString(): string {
    return `${this.tag} ${this.text}`;
  }
}

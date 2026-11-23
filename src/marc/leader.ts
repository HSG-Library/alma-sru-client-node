export const LEADER_LENGTH = 24;

/**
 * MARC 21 leader, see https://www.loc.gov/marc/bibliographic/bdleader.html
 *
 * Positions are 0-based as in the MARC standard. (The Java version read every position from 08 on one character
 * too early, e.g. its "indicator count" was position 09; see plan §12 B15.)
 */
export class Leader {
  readonly raw: string;

  /** @throws RangeError if `raw` is not exactly 24 characters */
  constructor(raw: string) {
    if (raw.length !== LEADER_LENGTH) {
      throw new RangeError(`Leader must have exactly ${LEADER_LENGTH} characters, got ${raw.length}`);
    }
    this.raw = raw;
    Object.freeze(this);
  }

  /** 00-04 Record length */
  get recordLength(): string {
    return this.raw.substring(0, 5);
  }

  /** 05 Record status: a increase in encoding level, c corrected/revised, d deleted, n new, p prepublication */
  get recordStatus(): string {
    return this.raw.substring(5, 6);
  }

  /** 06 Type of record: a language material, c notated music, e cartographic, g projected medium, m computer file, ... */
  get typeOfRecord(): string {
    return this.raw.substring(6, 7);
  }

  /** 07 Bibliographic level: a monographic component part, b serial component part, c collection, d subunit, i integrating resource, m monograph, s serial */
  get bibliographicLevel(): string {
    return this.raw.substring(7, 8);
  }

  /** 08 Type of control: `' '` no specified type, a archival */
  get typeOfControl(): string {
    return this.raw.substring(8, 9);
  }

  /** 09 Character coding scheme: `' '` MARC-8, a UCS/Unicode */
  get characterCodingScheme(): string {
    return this.raw.substring(9, 10);
  }

  /** 10 Indicator count: 2 */
  get indicatorCount(): string {
    return this.raw.substring(10, 11);
  }

  /** 11 Subfield code count: 2 */
  get subfieldCount(): string {
    return this.raw.substring(11, 12);
  }

  /** 12-16 Base address of data */
  get baseAddressOfData(): string {
    return this.raw.substring(12, 17);
  }

  /** 17 Encoding level: `' '` full, 1, 2, 3 abbreviated, 4 core, 5 partial, 7 minimal, 8 prepublication, u unknown, z n/a */
  get encodingLevel(): string {
    return this.raw.substring(17, 18);
  }

  /** 18 Descriptive cataloging form: `' '` non-ISBD, a AACR 2, c ISBD punctuation omitted, i ISBD punctuation included, n, u */
  get descriptiveCatalogingForm(): string {
    return this.raw.substring(18, 19);
  }

  /** 19 Multipart resource record level: `' '` not specified, a set, b part with independent title, c part with dependent title */
  get multipartResourceRecordLevel(): string {
    return this.raw.substring(19, 20);
  }

  /** 20 Length of the length-of-field portion: 4 */
  get lengthOfTheLengthOfFieldPortion(): string {
    return this.raw.substring(20, 21);
  }

  /** 21 Length of the starting-character-position portion: 5 */
  get lengthOfTheStartingCharacterPositionPortion(): string {
    return this.raw.substring(21, 22);
  }

  /** 22 Length of the implementation-defined portion: 0 */
  get lengthOfTheImplementationDefinedPortion(): string {
    return this.raw.substring(22, 23);
  }

  /** 23 Undefined: 0 */
  get undefinedPosition(): string {
    return this.raw.substring(23, 24);
  }

  toString(): string {
    return this.raw;
  }
}

import { XMLParser } from 'fast-xml-parser';

/**
 * The one central XML parser configuration (plan Phase 3, CLAUDE.md). Everything that parses XML in this library
 * goes through `parseXml`.
 *
 * - `parseTagValue`/`parseAttributeValue: false`: values stay strings (MMS IDs exceed 2^53, `007` must not become 7).
 * - `trimValues: false`: leader is exactly 24 characters, subfield text round-trips.
 * - `removeNSPrefix: true`: `marc:record` and `record` look the same.
 * - `isArray` for the repeatable MARC elements, so a single `datafield` is still an array.
 * - Entities are decoded exactly once, including numeric character references (the built-in decoder skips those).
 *
 * Text of an element with attributes ends up under `#text`, attributes under `@_<name>`.
 */
export const TEXT = '#text';
export const ATTR = '@_';

const ARRAY_ELEMENTS: ReadonlySet<string> = new Set(['record', 'controlfield', 'datafield', 'subfield']);

const PREDEFINED_ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes the five predefined XML entities and numeric character references, in a single pass. */
export function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(?:#x([0-9a-fA-F]+)|#([0-9]+)|(amp|lt|gt|quot|apos));/g,
    (match, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
      if (name !== undefined) {
        return PREDEFINED_ENTITIES[name] ?? match;
      }
      const codePoint = hex !== undefined ? Number.parseInt(hex, 16) : Number.parseInt(dec ?? '', 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    },
  );
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTR,
  textNodeName: TEXT,
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (name) => ARRAY_ELEMENTS.has(name),
  entityDecoder: {
    setExternalEntities: () => {},
    addInputEntities: () => {},
    reset: () => {},
    setXmlVersion: () => {},
    decode: decodeXmlEntities,
  },
});

export type XmlObject = { [key: string]: unknown };

export function parseXml(xml: string): XmlObject {
  return parser.parse(xml) as XmlObject;
}

export function isXmlObject(value: unknown): value is XmlObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asArray(value: unknown): unknown[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

/** Attribute value of a parsed element, if present. */
export function attribute(node: XmlObject, name: string): string | undefined {
  const value = node[ATTR + name];
  return typeof value === 'string' ? value : undefined;
}

/** Text content of a parsed element: the string itself, or its `#text`; `''` for an empty element. */
export function textOf(node: unknown): string {
  if (typeof node === 'string') {
    return node;
  }
  if (isXmlObject(node)) {
    const text = node[TEXT];
    return typeof text === 'string' ? text : '';
  }
  return '';
}

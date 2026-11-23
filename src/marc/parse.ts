import { asArray, attribute, isXmlObject, parseXml, textOf, type XmlObject } from '../util/xml.ts';
import { MarcRecord } from './marc-record.ts';

const MARC_CHILDREN = ['leader', 'controlfield', 'datafield'] as const;

/** A MARC `record` has MARC children; the SRU wrapper `record` (recordSchema, recordData, ...) has not. */
function isMarcRecordNode(node: unknown): node is XmlObject {
  return isXmlObject(node) && MARC_CHILDREN.some((child) => child in node);
}

/** Missing or blank indicator attribute: a space (indicators are exactly one character in MARC). */
function indicator(node: XmlObject, name: string): string {
  const value = attribute(node, name);
  return value === undefined || value === '' ? ' ' : value;
}

function toMarcRecord(node: XmlObject): MarcRecord {
  const leader = node.leader;
  const record = new MarcRecord(leader === undefined ? undefined : textOf(leader));
  for (const controlField of asArray(node.controlfield)) {
    if (isXmlObject(controlField)) {
      record.addControlField(attribute(controlField, 'tag') ?? '', textOf(controlField));
    }
  }
  for (const dataField of asArray(node.datafield)) {
    if (!isXmlObject(dataField)) {
      continue;
    }
    const field = record.addDataField(
      attribute(dataField, 'tag') ?? '',
      indicator(dataField, 'ind1'),
      indicator(dataField, 'ind2'),
    );
    for (const subField of asArray(dataField.subfield)) {
      if (isXmlObject(subField)) {
        field.addSubField(attribute(subField, 'code') ?? '', textOf(subField));
      }
    }
  }
  return record;
}

function collect(node: unknown, out: MarcRecord[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collect(item, out);
    }
    return;
  }
  if (!isXmlObject(node)) {
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'record') {
      for (const candidate of asArray(value)) {
        if (isMarcRecordNode(candidate)) {
          out.push(toMarcRecord(candidate));
        } else {
          collect(candidate, out);
        }
      }
    } else if (!key.startsWith('@_') && !key.startsWith('#') && !key.startsWith('?')) {
      collect(value, out);
    }
  }
}

/**
 * Parses all MARC `record` elements of a document, in document order: an SRU search response, a saved
 * `<records>` file, or a single `<record>`. Namespace prefixes are ignored.
 * Records without leader, control fields and data fields (`<record/>`) are not recognized as MARC records.
 */
export function parseMarcRecords(xml: string): MarcRecord[] {
  const records: MarcRecord[] = [];
  collect(parseXml(xml), records);
  return records;
}

/** Parses the first MARC record of a document. @throws Error if there is none. */
export function parseMarcRecord(xml: string): MarcRecord {
  const record = parseMarcRecords(xml)[0];
  if (record === undefined) {
    throw new Error('No MARC record found in XML');
  }
  return record;
}

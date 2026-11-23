import type { MarcRecord } from './marc-record.ts';

export const MARC_NAMESPACE = 'http://www.loc.gov/MARC21/slim';

export interface SerializeOptions {
  /** Indent with two spaces and put each element on its own line. Text content is never touched. Default `false`. */
  pretty?: boolean;
}

/** Escapes `& < > "` (and CR, which an XML parser would otherwise normalize away) exactly once. */
export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\r', '&#13;');
}

/** Serializes a record as MARCXML (`<record xmlns="http://www.loc.gov/MARC21/slim">...`), without XML declaration. */
export function serializeRecord(record: MarcRecord, options: SerializeOptions = {}): string {
  const pretty = options.pretty ?? false;
  const nl = pretty ? '\n' : '';
  const indent = (level: number): string => (pretty ? '  '.repeat(level) : '');

  const lines: string[] = [];
  lines.push(`${indent(0)}<record xmlns="${MARC_NAMESPACE}">`);
  if (record.leader !== undefined) {
    lines.push(`${indent(1)}<leader>${escapeXml(record.leader)}</leader>`);
  }
  for (const field of record.controlFields) {
    lines.push(`${indent(1)}<controlfield tag="${escapeXml(field.tag)}">${escapeXml(field.text)}</controlfield>`);
  }
  for (const field of record.dataFields) {
    lines.push(
      `${indent(1)}<datafield tag="${escapeXml(field.tag)}" ind1="${escapeXml(field.ind1)}" ind2="${escapeXml(field.ind2)}">`,
    );
    for (const subField of field.subFields) {
      lines.push(`${indent(2)}<subfield code="${escapeXml(subField.code)}">${escapeXml(subField.text)}</subfield>`);
    }
    lines.push(`${indent(1)}</datafield>`);
  }
  lines.push(`${indent(0)}</record>`);
  return lines.join(nl);
}

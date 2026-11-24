import { randomUUID } from 'node:crypto';
import { mkdir, open, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { MarcRecord } from '../marc/marc-record.ts';
import { getDefaultLogger, type Logger } from '../util/logger.ts';

type Records = Iterable<MarcRecord> | AsyncIterable<MarcRecord>;

export interface XmlOutputOptions {
  logger?: Logger;
  /** Indent the XML. Default `false`. */
  pretty?: boolean;
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

/** Characters that must not appear in a file name; an MMS ID never contains them, a damaged 001 might. */
const UNSAFE_FILENAME = /[\\/:*?"<>|]/g;

/**
 * Streams all records into one file: `<records>` with one `<record>` each. Creates missing parent directories,
 * overwrites an existing file. May be called repeatedly (grouped output). Returns the file path.
 */
export async function saveSingleFile(records: Records, file: string, options: XmlOutputOptions = {}): Promise<string> {
  const logger = options.logger ?? getDefaultLogger();
  const pretty = options.pretty ?? false;
  logger.info(`Write file '${file}'`);
  await mkdir(dirname(file), { recursive: true });
  const handle = await open(file, 'w');
  try {
    await handle.write(`${XML_DECLARATION}<records>${pretty ? '\n' : ''}`, null, 'utf8');
    for await (const record of records) {
      await handle.write(`${record.toXml({ pretty })}${pretty ? '\n' : ''}`, null, 'utf8');
    }
    await handle.write('</records>', null, 'utf8');
  } finally {
    await handle.close();
  }
  return file;
}

/**
 * One file per record in `directory`: `<001>.xml`, or `record-<timestamp>-<random>.xml` if the record has no
 * (usable) 001. A second record with the same 001 overwrites the first one. Returns the written paths.
 */
export async function saveEachRecord(
  records: Records,
  directory: string,
  options: XmlOutputOptions = {},
): Promise<string[]> {
  const logger = options.logger ?? getDefaultLogger();
  const pretty = options.pretty ?? false;
  await mkdir(directory, { recursive: true });
  const written: string[] = [];
  for await (const record of records) {
    const id = safeFileName(record.getControlField('001')?.text);
    const name = id ? `${id}.xml` : `record-${timestamp()}-${randomUUID().slice(0, 8)}.xml`;
    const file = join(directory, name);
    logger.info(`Write file '${file}'`);
    await writeFile(file, `${XML_DECLARATION}${record.toXml({ pretty })}`, 'utf8');
    written.push(file);
  }
  return written;
}

function timestamp(): string {
  return new Date().toISOString().replaceAll(/[-:.]/g, '').replace('T', '-').replace('Z', '');
}

/** Replaces path separators and other unsafe characters (incl. control characters) by `_`. */
function safeFileName(text: string | undefined): string {
  if (text === undefined) {
    return '';
  }
  const noControl = Array.from(text, (ch) => (ch.charCodeAt(0) < 32 ? '_' : ch)).join('');
  return noControl.replace(UNSAFE_FILENAME, '_').trim();
}

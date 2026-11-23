import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { SruClientBuilder } from '../client/sru-client.ts';
import type { Logger } from '../util/logger.ts';
import { generateIdxSource } from './codegen.ts';
import { parseExplainResponse } from './explain.ts';

const USAGE = `Usage: alma-sru-generate (--url <sru-base-url> | --from <explain.xml>) [--out <file.ts>] [--import-from <module>]

  --url          SRU base URL; the explain response is fetched from it
  --from         read a saved explain response instead
  --out          output file (default: stdout)
  --import-from  module that exports defineIndex (default: alma-sru-client)
`;

export interface Io {
  out(text: string): void;
  err(text: string): void;
}

/** Progress goes to stderr so that `--out`-less runs print only the generated code on stdout. */
function stderrLogger(io: Io): Logger {
  const write = (message: string): void => io.err(`${message}\n`);
  return { debug: () => {}, info: write, warn: write, error: write };
}

/** CLI entry point without side effects on the process; returns the exit code. */
export async function main(argv: readonly string[], io: Io): Promise<number> {
  let values: { url?: string; from?: string; out?: string; 'import-from'?: string; help?: boolean };
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        url: { type: 'string' },
        from: { type: 'string' },
        out: { type: 'string' },
        'import-from': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
    }).values;
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
    return 2;
  }
  if (values.help) {
    io.out(USAGE);
    return 0;
  }
  if ((values.url === undefined) === (values.from === undefined)) {
    io.err(`Pass exactly one of --url and --from.\n${USAGE}`);
    return 2;
  }
  try {
    const source = values.url ?? values.from ?? '';
    const xml =
      values.url !== undefined
        ? await SruClientBuilder.create(values.url, { logger: stderrLogger(io) }).explain()
        : await readFile(values.from ?? '', 'utf8');
    const metas = parseExplainResponse(xml);
    if (metas.length === 0) {
      io.err(`No indexes found in the explain response from ${source}\n`);
      return 1;
    }
    const importFrom = values['import-from'];
    const code = generateIdxSource(metas, importFrom === undefined ? { source } : { source, importFrom });
    if (values.out === undefined) {
      io.out(code);
    } else {
      await mkdir(dirname(values.out), { recursive: true });
      await writeFile(values.out, code, 'utf8');
      io.err(`Wrote ${metas.length} indexes to ${values.out}\n`);
    }
    return 0;
  } catch (error) {
    io.err(`alma-sru-generate: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

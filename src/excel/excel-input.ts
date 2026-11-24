import ExcelJS from 'exceljs';
import { getDefaultLogger, type Logger } from '../util/logger.ts';

export interface ExcelInputOptions {
  logger?: Logger;
}

const COLUMN = /^[A-Za-z]{1,3}$/;
const NUMBERS_ONLY = /^[0-9]+$/;

/** Reads single columns of the first sheet of an .xlsx file. */
export class ExcelInputHelper {
  readonly #path: string;
  readonly #logger: Logger | undefined;

  constructor(path: string, options: ExcelInputOptions = {}) {
    this.#path = path;
    this.#logger = options.logger;
  }

  /** One entry per row up to the last used row; a missing or empty cell gives `''` (keeps two columns aligned). */
  loadColumn(column: string): Promise<string[]> {
    return this.loadColumnWithFilter(column, () => true);
  }

  /** Entries that consist of digits only (e.g. MMS IDs). */
  loadNumbersColumn(column: string): Promise<string[]> {
    return this.loadColumnWithFilter(column, (text) => NUMBERS_ONLY.test(text));
  }

  /** Entries for which `filter` is true; non-matching entries are dropped (so alignment with other columns is lost). */
  async loadColumnWithFilter(column: string, filter: (text: string) => boolean): Promise<string[]> {
    if (!COLUMN.test(column)) {
      throw new RangeError(`Invalid column '${column}': expected letters such as 'A' or 'AB'`);
    }
    const letter = column.toUpperCase();
    const logger = this.#logger ?? getDefaultLogger();
    logger.info(`Loading column '${letter}' from file '${this.#path}'`);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.#path);
    const sheet = workbook.worksheets[0];
    if (sheet === undefined) {
      return [];
    }

    const values: string[] = [];
    for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber++) {
      const cell = sheet.getRow(rowNumber).getCell(letter);
      if (typeof cell.value === 'number' && !Number.isSafeInteger(cell.value) && Number.isInteger(cell.value)) {
        logger.warn(
          `Cell ${letter}${rowNumber} holds the number ${cell.text}, which exceeds the safe integer range; ` +
            'digits were already lost in Excel. Store IDs as text.',
        );
      }
      const text = cell.text;
      if (filter(text)) {
        values.push(text);
      }
    }
    return values;
  }
}

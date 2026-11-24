import ExcelJS from 'exceljs';

const SHEET_NAME = 'Sheet 1';

/** Writes rows as text cells into a new .xlsx file (sheet `Sheet 1`). Returns the file path. */
export class ExcelOutputHelper {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async writeRows(rows: Iterable<readonly string[]>): Promise<string> {
    const { workbook, sheet } = newWorkbook();
    for (const row of rows) {
      sheet.addRow([...row]);
    }
    await workbook.xlsx.writeFile(this.#path);
    return this.#path;
  }

  /** Each entry becomes a row: the key in column A (bold), the values from column B. Insertion order is kept. */
  async writeRowsWithLead(rows: ReadonlyMap<string, readonly string[]>): Promise<string> {
    const { workbook, sheet } = newWorkbook();
    for (const [lead, values] of rows) {
      const row = sheet.addRow([lead, ...values]);
      row.getCell(1).font = { bold: true };
    }
    await workbook.xlsx.writeFile(this.#path);
    return this.#path;
  }
}

function newWorkbook(): { workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet } {
  const workbook = new ExcelJS.Workbook();
  return { workbook, sheet: workbook.addWorksheet(SHEET_NAME) };
}

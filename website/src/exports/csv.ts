/** Writes comma separated files that are safe to open in Excel. */

export type Cell = string | number | null;
export interface Table {
  columns: string[];
  rows: Cell[][];
}

/**
 * Excel runs text that starts with one of these as a formula. A student could type a formula as
 * their name, so an apostrophe goes in front to make Excel treat it as plain text.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function writeCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function writeCsv({ columns, rows }: Table): string {
  return [columns, ...rows].map((row) => `${row.map(writeCell).join(",")}\n`).join("");
}

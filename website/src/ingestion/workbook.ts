/** Reads the first worksheet of an Excel file as text. An .xlsx file is a ZIP of XML files. */

import { PlannerError } from "../domain/types";
import { listArchive, readArchive } from "./archive";
import type { FileRecord } from "./records";

/** Workbooks are mostly repeated text, so a normal 10 MB file can unpack to much more. */
const MAX_UNPACKED_BYTES = 100_000_000;
const UNREADABLE = "This Excel file could not be read. Save it again as .xlsx or as CSV.";

/** Built-in number formats that show a date or time. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

/** Find elements by name, ignoring any "x:" prefix some programs add. */
const elements = (parent: Document | Element, name: string): Element[] => [
  ...parent.getElementsByTagNameNS("*", name),
];

const attribute = (element: Element | undefined, name: string): string =>
  element?.getAttribute(name) ?? "";

/** Join every <t>, skipping pronunciation guides, which are not part of the cell. */
const cellText = (element: Element): string =>
  elements(element, "t")
    .filter((node) => (node.parentNode as Element | null)?.localName !== "rPh")
    .map((node) => node.textContent ?? "")
    .join("");

/** "BC7" to 54. Columns count from 0. */
function columnIndex(reference: string): number {
  let index = 0;
  for (const letter of reference.match(/^[A-Z]+/)?.[0] ?? "") {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
}

/** Excel stores dates as days since 1899-12-30, or since 1904-01-01 in some older Mac files. */
function serialDate(serial: number, uses1904: boolean): string {
  const days = serial + (uses1904 ? 1462 : 0) - 25_569;
  const date = new Date(Math.round(days * 86_400) * 1000);
  return Number.isNaN(date.getTime())
    ? String(serial)
    : date.toISOString().slice(0, 19).replace("T", " ");
}

function dateStyles(styles: Document | null): Set<number> {
  if (!styles) return new Set();
  const dateIds = new Set(DATE_FORMATS);
  for (const format of elements(styles, "numFmt")) {
    // Drop quoted text, escaped letters, and [Red]-style tags before looking for date letters.
    const code = attribute(format, "formatCode").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "");
    if (/[dmyhs]/i.test(code)) dateIds.add(Number(attribute(format, "numFmtId")));
  }
  const cellFormats = elements(styles, "cellXfs")[0];
  const found = new Set<number>();
  if (!cellFormats) return found;
  for (const [index, format] of elements(cellFormats, "xf").entries()) {
    if (dateIds.has(Number(attribute(format, "numFmtId")))) found.add(index);
  }
  return found;
}

export function readWorkbook(bytes: Uint8Array): FileRecord[] {
  const names = listArchive(bytes);
  const fixed = [
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/sharedStrings.xml",
    "xl/styles.xml",
  ];
  const sheets = names.filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
  const files = readArchive(bytes, [...fixed, ...sheets], MAX_UNPACKED_BYTES);

  const parse = (name: string): Document | null => {
    const content = files.get(name);
    if (!content) return null;
    const document = new DOMParser().parseFromString(
      new TextDecoder().decode(content),
      "application/xml",
    );
    if (elements(document, "parsererror").length > 0) throw new PlannerError(UNREADABLE);
    return document;
  };

  const workbook = parse("xl/workbook.xml");
  const links = parse("xl/_rels/workbook.xml.rels");
  const firstSheet = workbook && elements(workbook, "sheet")[0];
  if (!workbook || !links || !firstSheet) throw new PlannerError(UNREADABLE);
  const linkId = [...firstSheet.attributes].find((item) => item.localName === "id")?.value;
  const target = attribute(
    elements(links, "Relationship").find((link) => attribute(link, "Id") === linkId),
    "Target",
  );
  const sheet = parse(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  if (!sheet) throw new PlannerError(UNREADABLE);

  const strings = parse("xl/sharedStrings.xml");
  const shared = strings ? elements(strings, "si").map(cellText) : [];
  const dates = dateStyles(parse("xl/styles.xml"));
  const uses1904 = /^(1|true)$/.test(attribute(elements(workbook, "workbookPr")[0], "date1904"));

  const readCell = (cell: Element): string => {
    const type = attribute(cell, "t");
    if (type === "inlineStr") return cellText(cell);
    const value = elements(cell, "v")[0]?.textContent ?? "";
    if (type === "s") return shared[Number(value)] ?? "";
    if (type === "b") return value === "1" ? "True" : "False";
    if (type !== "" && type !== "n") return value;
    if (value === "" || Number.isNaN(Number(value))) return value;
    return dates.has(Number(attribute(cell, "s")))
      ? serialDate(Number(value), uses1904)
      : String(Number(value));
  };

  const rows = elements(sheet, "row").map((row) => {
    const values: string[] = [];
    let next = 0;
    for (const cell of elements(row, "c")) {
      const reference = attribute(cell, "r");
      const column = reference ? columnIndex(reference) : next;
      values[column] = readCell(cell);
      next = column + 1;
    }
    return { number: Number(attribute(row, "r")) || 0, values };
  });

  const headerIndex = rows.findIndex(({ values }) => values.some(Boolean));
  const headerRow = rows[headerIndex];
  if (!headerRow) return [];
  const toRecord = (values: string[]): FileRecord =>
    new Map(
      headerRow.values.flatMap((header, column) =>
        header ? [[header, values[column] ?? ""] as const] : [],
      ),
    );

  // Files leave out empty rows. Put them back so the review table shows the real row numbers.
  const emptyRecord = toRecord([]);
  const records: FileRecord[] = [];
  for (const { number, values } of rows.slice(headerIndex + 1)) {
    while (records.length < number - headerRow.number - 1) records.push(emptyRecord);
    records.push(toRecord(values));
  }
  return records;
}

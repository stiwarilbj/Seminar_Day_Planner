/** Reads comma, tab, or semicolon separated files. */

import { PlannerError } from "../domain/types";
import { type FileRecord, isBlank } from "./records";

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes); // Excel's plain "CSV" format
  }
}

interface Line {
  values: string[];
  /** The line of the file this row ends on, for error messages. */
  lineNumber: number;
}

function* readLines(text: string, delimiter: string): Generator<Line> {
  let values: string[] = [];
  let value = "";
  let quoted = false;
  let lineNumber = 1;
  for (let i = 0; i < text.length; i++) {
    const character = text[i] as string;
    if (quoted) {
      if (character !== '"') {
        if (character === "\n") lineNumber++;
        value += character;
      } else if (text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (character === '"' && value === "") {
      quoted = true;
    } else if (character === delimiter) {
      values.push(value);
      value = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[i + 1] === "\n") i++;
      yield { values: [...values, value], lineNumber };
      values = [];
      value = "";
      lineNumber++;
    } else {
      value += character;
    }
  }
  if (value !== "" || values.length > 0) yield { values: [...values, value], lineNumber };
}

function findDelimiter(text: string): string {
  const header = text.trimStart().split("\n", 1)[0] ?? "";
  const count = (delimiter: string) => header.split(delimiter).length;
  return [",", "\t", ";"].reduce((best, next) => (count(next) > count(best) ? next : best));
}

export function readDelimited(bytes: Uint8Array): FileRecord[] {
  const text = decodeText(bytes);
  const records: FileRecord[] = [];
  let headers: string[] | undefined;
  for (const { values, lineNumber } of readLines(text, findDelimiter(text))) {
    if (values.length === 1 && values[0] === "") continue; // An empty line
    if (!headers) {
      headers = values;
      continue;
    }
    if (values.slice(headers.length).some((value) => !isBlank(value))) {
      throw new PlannerError(
        `Line ${lineNumber} has more values than the header row. ` +
          'Put quotes around any value that contains a comma, such as "1,2,3,4".',
      );
    }
    records.push(new Map(headers.map((header, index) => [header, values[index] ?? ""])));
  }
  return records;
}

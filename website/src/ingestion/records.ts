/** One row of an uploaded file: column header to value. A Map, so no header can act as code. */
export type FileRecord = Map<string, unknown>;

export function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === "";
}

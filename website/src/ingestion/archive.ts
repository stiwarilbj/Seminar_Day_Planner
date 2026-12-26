/** Opens ZIP files without trusting them. Excel workbooks are ZIP files too. */

import { unzipSync } from "fflate";
import { MAX_FILE_BYTES } from "../domain/rules";
import { PlannerError } from "../domain/types";

/** List the files in a ZIP without unpacking any of them. */
export function listArchive(bytes: Uint8Array): string[] {
  const names: string[] = [];
  try {
    unzipSync(bytes, {
      filter: (file) => {
        names.push(file.name);
        return false;
      },
    });
  } catch {
    throw new PlannerError("This ZIP file could not be opened.");
  }
  return names;
}

/**
 * Unpack the named files. `limit` caps their combined unpacked size, because a tiny ZIP can
 * claim to hold gigabytes.
 */
export function readArchive(
  bytes: Uint8Array,
  names: string[],
  limit = MAX_FILE_BYTES,
): Map<string, Uint8Array> {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (!names.includes(file.name)) return false;
      total += file.originalSize;
      if (total > limit) {
        throw new PlannerError(`This file unpacks to more than ${limit / 1_000_000} MB.`);
      }
      return true;
    },
  });
  return new Map(Object.entries(files));
}

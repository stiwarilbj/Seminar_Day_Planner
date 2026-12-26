/** Compare text without caring about capital letters. */
export const fold = (value: string): string => value.toLowerCase();

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Alphabetical order for names and titles. */
export const byText = (a: string, b: string): number => collator.compare(a, b);

export const plural = (count: number, word: string): string =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

export function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

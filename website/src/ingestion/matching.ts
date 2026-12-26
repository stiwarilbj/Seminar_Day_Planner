/**
 * Finds the seminar a student probably meant when they misspelled one.
 *
 * `similarity` gives the same answers as SequenceMatcher.ratio() in Python's difflib, so the
 * website and the Python app make the same guesses.
 */

const DIRECT_MATCH = 0.62;
const WORD_MATCH = 0.38;
const IGNORED_WORDS = new Set("a and in intro lab of the to".split(" "));

type Range = [aStart: number, aEnd: number, bStart: number, bEnd: number];

/** 1 when the texts are the same, 0 when they share nothing. */
export function similarity(first: string, second: string): number {
  const a = [...first];
  const b = [...second];
  if (a.length + b.length === 0) return 1;

  const positions = new Map<string, number[]>();
  for (const [index, character] of b.entries()) {
    const found = positions.get(character);
    if (found) found.push(index);
    else positions.set(character, [index]);
  }

  // Take the longest shared run, then do the same on each side of it.
  let matched = 0;
  const ranges: Range[] = [[0, a.length, 0, b.length]];
  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const [aStart, aEnd, bStart, bEnd] = range;
    let [bestA, bestB, bestSize] = [aStart, bStart, 0];
    let lengths = new Map<number, number>();
    for (let i = aStart; i < aEnd; i++) {
      const next = new Map<number, number>();
      for (const j of positions.get(a[i] as string) ?? []) {
        if (j < bStart || j >= bEnd) continue;
        const size = (lengths.get(j - 1) ?? 0) + 1;
        next.set(j, size);
        if (size > bestSize) [bestA, bestB, bestSize] = [i - size + 1, j - size + 1, size];
      }
      lengths = next;
    }
    if (bestSize === 0) continue;
    matched += bestSize;
    ranges.push([aStart, bestA, bStart, bestB]);
    ranges.push([bestA + bestSize, aEnd, bestB + bestSize, bEnd]);
  }
  return (2 * matched) / (a.length + b.length);
}

function best(options: string[], score: (option: string) => number): [number, string] {
  let winner: [number, string] = [0, ""];
  for (const option of options) {
    const value = score(option);
    if (value > winner[0] || (value === winner[0] && option > winner[1])) {
      winner = [value, option];
    }
  }
  return winner;
}

const keywords = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !IGNORED_WORDS.has(word)),
  );

export function closestSeminar(choice: string, titles: string[]): string | null {
  const [directScore, direct] = best(titles, (title) => similarity(title, choice));
  if (directScore >= DIRECT_MATCH) return direct;

  const wanted = keywords(choice);
  const [score, match] = best(titles, (title) => {
    const words = keywords(title);
    const shared = [...words].filter((word) => wanted.has(word)).length;
    const total = new Set([...words, ...wanted]).size;
    const wordScore = total ? shared / total : 0;
    return wordScore * 0.75 + similarity(choice.toLowerCase(), title.toLowerCase()) * 0.25;
  });
  return score >= WORD_MATCH ? match : null;
}

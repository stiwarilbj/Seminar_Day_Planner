/** Understands the "Extra rule" box in the schedule builder. */

export interface ExtraRule {
  prioritizeSeniors: boolean;
  prioritizeEarlierSubmissions: boolean;
  /** Plain names of the rules that were found, including ones that are always on. */
  recognized: string[];
  /** Set when some of the text was not understood. Nothing should be applied then. */
  warning: string | null;
}

const RULES = {
  "balance lunch": ["balance lunch", "keep lunch groups balanced"],
  "prioritize seniors": ["prioritize seniors", "give seniors", "seniors first"],
  "prioritize earlier submissions": ["earlier submissions", "first submitted", "submitted first"],
  "maximize preferences": ["maximize first choices", "first choice"],
};
const FILLER = new Set("and please the their to try".split(" "));

export function parseExtraRule(text: string): ExtraRule {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  const recognized: string[] = [];
  let remainder = words;
  for (const [rule, phrases] of Object.entries(RULES)) {
    const found = phrases.filter((phrase) => words.includes(phrase));
    if (found.length === 0) continue;
    recognized.push(rule);
    for (const phrase of found.sort((a, b) => b.length - a.length)) {
      remainder = remainder.replaceAll(phrase, " ");
    }
  }

  const unsupported = (remainder.match(/[a-z0-9]+/g) ?? []).filter((word) => !FILLER.has(word));
  let warning: string | null = null;
  if (unsupported.length > 0) {
    warning = `Unsupported rule language: '${unsupported.join(" ")}'.`;
  } else if (words && recognized.length === 0) {
    warning = "No supported rule was found.";
  }
  return {
    prioritizeSeniors: recognized.includes("prioritize seniors"),
    prioritizeEarlierSubmissions: recognized.includes("prioritize earlier submissions"),
    recognized,
    warning,
  };
}

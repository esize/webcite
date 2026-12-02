/**
 * Labels numbered legislation such as "Part II § 3(1)(a)". A passage gets a
 * label only when its place in the numbering is clear.
 */
const PART = /^part\s+([ivxlc]+|\d+)\b/i;
// "1 - Title", "1. Title" or "1: Title". A dot or colon needs a space after it,
// so numbers such as "0.41000" or "1.5" are not mistaken for sections.
const SECTION = /^(?:§\s*)?([1-9]\d{0,2})\s*(?:[-–—]\s*|[.:]\s+|\s{2,})\S/;
const CLAUSE = /^\(([0-9]{1,3}|[a-z]{1,2}|[ivxlc]{1,6})\)\s*\S/i;

type Level = "number" | "letter" | "roman";

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

function romanToNumber(value: string): number | null {
  if (!/^[ivxlc]+$/.test(value)) return null;
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    const current = ROMAN[value[index]];
    const next = ROMAN[value[index + 1]] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

function clauseLevel(
  value: string,
  clauses: { level: Level; value: string }[],
  lastLetter: string | null,
): Level {
  if (/^\d+$/.test(value)) return "number";

  const lower = value.toLowerCase();
  const hasLetter = clauses.some((clause) => clause.level === "letter");
  if (lower === "i" && hasLetter && lastLetter !== "h") return "roman";

  // Continue roman numerals only with the next number, so "(c)" stays a letter.
  const lastRoman = clauses.findLast((clause) => clause.level === "roman");
  const previous = lastRoman && romanToNumber(lastRoman.value);
  if (previous && romanToNumber(lower) === previous + 1) return "roman";

  return "letter";
}

const ORDER: Level[] = ["number", "letter", "roman"];

export function labelPassages(texts: string[]): (string | null)[] {
  let part: string | null = null;
  let section: string | null = null;
  let clauses: { level: Level; value: string }[] = [];
  let lastLetter: string | null = null;

  return texts.map((raw) => {
    const text = raw.trim();

    const partMatch = PART.exec(text);
    if (partMatch) {
      part = partMatch[1].toUpperCase();
      section = null;
      clauses = [];
      return `Part ${part}`;
    }

    const sectionMatch = SECTION.exec(text);
    if (sectionMatch) {
      section = sectionMatch[1];
      clauses = [];
      lastLetter = null;
      return sectionLabel(part, section, []);
    }

    const clauseMatch = CLAUSE.exec(text);
    if (clauseMatch && section) {
      const value = clauseMatch[1];
      const level = clauseLevel(value, clauses, lastLetter);
      const depth = ORDER.indexOf(level);
      clauses = clauses.filter((clause) => ORDER.indexOf(clause.level) < depth);
      clauses.push({ level, value: level === "number" ? value : value.toLowerCase() });
      if (level === "letter") lastLetter = value.toLowerCase();
      return sectionLabel(part, section, clauses.map((clause) => clause.value));
    }

    return null;
  });
}

function sectionLabel(part: string | null, section: string, clauses: string[]) {
  const suffix = clauses.map((clause) => `(${clause})`).join("");
  return `${part ? `Part ${part} ` : ""}§ ${section}${suffix}`;
}

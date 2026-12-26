/**
 * Labels numbered legislation such as "Part II § 3(1)(a)". A passage gets a
 * label only when its place in the numbering is clear.
 */
const PART = /^part\s+([ivxlc]+|\d+)\b/i;
// "ARTICLE II. Title", but not a sentence such as "Article II of the Constitution".
const ARTICLE = /^article\s+([ivxlc]+|\d+)\s*(?:$|[.:–—-])/i;
// "I. Definitions", in a document that writes "ARTICLE II." for the rest.
const BARE_ARTICLE = /^([IVXLC]+)\.\s+\S/;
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

function divisionHeading(text: string, bareArticles: boolean): string | null {
  const part = PART.exec(text);
  if (part) return `Part ${part[1].toUpperCase()}`;
  const article = ARTICLE.exec(text);
  if (article) return `Article ${article[1].toUpperCase()}`;
  const bare = bareArticles ? BARE_ARTICLE.exec(text) : null;
  return bare ? `Article ${bare[1]}` : null;
}

/**
 * Some Articles number their Sections "(1) Title" and a Section's clauses
 * "1.": once an Article has a "(1)" Section, "1." there is a clause.
 */
export function labelPassages(texts: string[]): (string | null)[] {
  const firstArticle = texts.findIndex((text) => ARTICLE.test(text.trim()));
  let division: string | null = null;
  let parenSections = false;
  let section: string | null = null;
  let clauses: { level: Level; value: string }[] = [];
  let lastLetter: string | null = null;

  return texts.map((raw, index) => {
    const text = raw.trim();

    // "I. Definitions" is an Article only ahead of the first "ARTICLE II.", as the heading it forgot to write out.
    const heading = divisionHeading(text, index < firstArticle && !division?.startsWith("Part"));
    if (heading) {
      division = heading;
      parenSections = false;
      section = null;
      clauses = [];
      return heading;
    }

    const sectionMatch = SECTION.exec(text);
    const clauseMatch = CLAUSE.exec(text);
    const numbered = clauseMatch && /^\d+$/.test(clauseMatch[1]) ? clauseMatch[1] : null;
    if (numbered && division?.startsWith("Article") && !section) parenSections = true;
    const startsSection = parenSections ? (numbered ?? null) : sectionMatch?.[1];
    if (startsSection) {
      section = startsSection;
      clauses = [];
      lastLetter = null;
      return sectionLabel(division, section, []);
    }

    const value = clauseMatch?.[1] ?? (parenSections ? sectionMatch?.[1] : undefined);
    if (value && section) {
      const level = clauseLevel(value, clauses, lastLetter);
      const depth = ORDER.indexOf(level);
      clauses = clauses.filter((clause) => ORDER.indexOf(clause.level) < depth);
      clauses.push({ level, value: level === "number" ? value : value.toLowerCase() });
      if (level === "letter") lastLetter = value.toLowerCase();
      return sectionLabel(division, section, clauses.map((clause) => clause.value));
    }

    return null;
  });
}

function sectionLabel(division: string | null, section: string, clauses: string[]) {
  const suffix = clauses.map((clause) => `(${clause})`).join("");
  return `${division ? `${division} ` : ""}§ ${section}${suffix}`;
}

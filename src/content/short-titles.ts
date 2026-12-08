import type { ThreadCorrections } from "@/admin/corrections";
import { type BbNode, parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";

const CLAUSE = /\bthis (?:act|resolution|bill|law|amendment|code|order)\s+(?:shall|may)\s+be\s+(?:cited|referred to|known)\s+as\s+(.+)/i;
const QUOTES = `"'“”‘’`;
const OPENS_WITH_QUOTE = new RegExp(`^(?:the\\s+)?[${QUOTES}]`, "i");
const EDGES = new RegExp(`^[\\s${QUOTES}]+|[\\s${QUOTES}.,;:]+$`, "g");
const MAX_LENGTH = 150;

/** Compares names ignoring case, quotes and punctuation. */
export const sameName = (a: string, b: string) => normalize(a) === normalize(b);
const normalize = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function clean(part: string) {
  return part
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:as\s+)?(?:the\s+)?/i, "")
    .replace(/\s+for short\W*$/i, "")
    .replace(EDGES, "");
}

function namesIn(rest: string): string[] {
  const clause = rest.split(new RegExp(`(?<=[.;][${QUOTES}]?)\\s+`))[0];
  // Quoted names may contain "or" and commas, so only those right after a closing quote separate them.
  const separator = OPENS_WITH_QUOTE.test(clause)
    ? new RegExp(`(?<=[${QUOTES}][.,]?)\\s*,?\\s+or\\s+|(?<=[${QUOTES}]\\.?),\\s*`, "i")
    : /,?\s+or\s+/i;
  const names: string[] = [];
  for (const name of clause.split(separator).map(clean)) {
    if (!/\p{L}/u.test(name) || name.length > MAX_LENGTH) continue;
    if (!names.some((known) => sameName(known, name))) names.push(name);
  }
  return names;
}

/** Where the names start in a "This Act may be cited as" line, and the names, or null for any other line. */
export function shortTitleClause(line: string): { start: number; names: string[] } | null {
  const match = CLAUSE.exec(line);
  if (!match) return null;
  return { start: match.index + match[0].length - match[1].length, names: namesIn(match[1]) };
}

/** The names a document gives itself in its first "This Act may be cited as" line. */
export function detectShortTitles(lines: string[]): string[] {
  for (const line of lines) {
    const clause = shortTitleClause(line);
    if (clause) return clause.names;
  }
  return [];
}

/** Names as a "may be cited as" line lists them: "the 'A', the 'B' or the 'C'". */
export function formatShortTitles(names: string[]): string {
  const quoted = names.map((name) => `the '${name}'`);
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} or ${quoted.at(-1)}` : (quoted[0] ?? "");
}

/** Detects Short Titles from a document's own text, first post first. */
export function detectShortTitlesIn(posts: BbNode[][]): string[] {
  return detectShortTitles(posts.flatMap((nodes) => passages(segment(nodes)).map((item) => item.text)));
}

/**
 * A document's Short Titles, detected from its first post and the posts an
 * admin marked as its text. An admin's list replaces the detected one.
 */
export function shortTitlesOf(
  posts: { postId: number; message: string }[],
  firstPostId: number,
  corrections: Pick<ThreadCorrections, "postRoles" | "shortTitles">,
) {
  const ownText = posts
    .filter((post) => post.postId === firstPostId || corrections.postRoles.get(post.postId) === "act_text")
    .toSorted((a, b) => Number(b.postId === firstPostId) - Number(a.postId === firstPostId));
  const detected = detectShortTitlesIn(ownText.map((post) => parseBbCode(post.message)));
  return { detected, current: corrections.shortTitles ?? detected };
}

/** The Short Titles worth showing beside a title: those that differ from it. */
export const otherShortTitles = (shortTitles: string[], title: string) => shortTitles.filter((name) => !sameName(name, title));

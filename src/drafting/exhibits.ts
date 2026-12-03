import type { JSONContent } from "@tiptap/core";

/** An exhibit number at the start of a spoiler's title, such as `P-001` in `"Exhibit P-001: Chat log"`. */
const NUMBER = /^\s*["']?\s*(?:exhibit\s+)?([A-Z]{1,3})-0*(\d{1,4})(?!\d)/i;

export type ExhibitNumber = { prefix: string; number: number; label: string };

/** The exhibit number a spoiler title starts with, if any. */
export function exhibitNumber(title: string | null | undefined): ExhibitNumber | null {
  const match = NUMBER.exec(title ?? "");
  if (!match) return null;
  const prefix = match[1].toUpperCase();
  const number = Number(match[2]);
  return { prefix, number, label: formatExhibit(prefix, number) };
}

/** An exhibit number written in text, such as "P-001" in "as shown in P-001". */
export const EXHIBIT_MENTION = /(?<![A-Za-z0-9])([A-Z]{1,3})-(\d{1,4})(?!\d)/g;

/** Splits text into plain parts and exhibit numbers, which keep their text and get their usual label. */
export function splitExhibitMentions(text: string): (string | { text: string; label: string })[] {
  const parts: (string | { text: string; label: string })[] = [];
  let last = 0;
  for (const match of text.matchAll(EXHIBIT_MENTION)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ text: match[0], label: formatExhibit(match[1], Number(match[2])) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export const formatExhibit = (prefix: string, number: number) => `${prefix}-${String(number).padStart(3, "0")}`;

/** The highest exhibit number filed so far for each prefix, from posts' spoiler titles. */
export function highestExhibits(messages: string[]): Record<string, number> {
  const highest: Record<string, number> = {};
  for (const message of messages) {
    for (const match of message.matchAll(/\[spoiler=([^\]]*)\]/gi)) {
      const found = exhibitNumber(match[1]);
      if (found) highest[found.prefix] = Math.max(highest[found.prefix] ?? 0, found.number);
    }
  }
  return highest;
}

const DEFENCE_KINDS = new Set(["answer", "plea"]);

/** Plaintiff or prosecution exhibits are P, the defence's D, and an Applicant's A, as in Commerce Petitions. */
export function defaultPrefix(kind: string | null, applicant = false): string {
  if (applicant) return "A";
  return kind && DEFENCE_KINDS.has(kind) ? "D" : "P";
}

export function exhibitTitles(doc: JSONContent): string[] {
  const own = doc.type === "exhibit" ? [String(doc.attrs?.title ?? "")] : [];
  return [...own, ...(doc.content ?? []).flatMap(exhibitTitles)];
}

/**
 * The next exhibit for a Draft: the prefix of its last exhibit, or the
 * filer's side (A when the caption names an Applicant), numbered after both the Draft's own exhibits and those
 * already filed in the Case.
 */
export function nextExhibit(titles: string[], kind: string | null, filed: Record<string, number>, applicant = false): string {
  const numbers = titles.map(exhibitNumber).filter((found) => found !== null);
  const prefix = numbers.at(-1)?.prefix ?? defaultPrefix(kind, applicant);
  const highest = Math.max(filed[prefix] ?? 0, ...numbers.filter((found) => found.prefix === prefix).map((found) => found.number));
  return formatExhibit(prefix, highest + 1);
}

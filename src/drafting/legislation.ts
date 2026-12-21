import type { JSONContent } from "@tiptap/core";
import { isTownKey, type TownKey } from "@/content/towns";

/** Paragraphs that divide a Bill or Resolution: "PART I — TITLE" and "1. Title". */
export const DIVISIONS = ["part", "section"] as const;
export type Division = (typeof DIVISIONS)[number];

export const isDivision = (value: unknown): value is Division => DIVISIONS.some((division) => division === value);

const NUMERALS: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
  [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

export function toRoman(value: number): string {
  let rest = Math.max(1, Math.floor(value));
  let out = "";
  for (const [amount, numeral] of NUMERALS) {
    while (rest >= amount) {
      out += numeral;
      rest -= amount;
    }
  }
  return out;
}

/** The Town a bill is drafted for, kept on the document, or null for Congress. */
export const draftTown = (doc: JSONContent | null | undefined): TownKey | null => (isTownKey(doc?.attrs?.town) ? doc.attrs.town : null);

/**
 * "PART II — " and "3. ", numbered through the whole Act as the Legislative
 * Standards Act's template does. Towns' bill formats write "PART II - " and "3 - ".
 */
export function divisionLabel(division: Division, number: number, isTown = false): string {
  const dash = isTown ? "-" : "—";
  if (division === "part") return `PART ${toRoman(number).toUpperCase()} ${dash} `;
  return isTown ? `${number} - ` : `${number}. `;
}

/** "(1)", then "(a)" inside it, then "(i)". */
export function clauseLabel(number: number, depth: number): string {
  if (depth % 3 === 1) return `(${String.fromCharCode(97 + (number - 1) % 26)})`;
  if (depth % 3 === 2) return `(${toRoman(number)})`;
  return `(${number})`;
}

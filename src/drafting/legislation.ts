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

/** "PART II — " and "3. ", numbered through the whole Act as the Legislative Standards Act's template does. */
export const divisionLabel = (division: Division, number: number) =>
  division === "part" ? `PART ${toRoman(number).toUpperCase()} — ` : `${number}. `;

/** "(1)", then "(a)" inside it, then "(i)". */
export function clauseLabel(number: number, depth: number): string {
  if (depth % 3 === 1) return `(${String.fromCharCode(97 + (number - 1) % 26)})`;
  if (depth % 3 === 2) return `(${toRoman(number)})`;
  return `(${number})`;
}

import { type BbNode, plainText } from "@/bbcode/parse";

export const OUTCOMES = {
  plaintiff: "For the plaintiff's side",
  defendant: "For the defendant's side",
  guilty: "Guilty",
  not_guilty: "Not guilty",
  mixed: "Guilty on some charges",
  dismissed: "Dismissed",
  affirmed: "Affirmed",
  reversed: "Reversed",
  remanded: "Remanded",
  granted: "Granted",
  denied: "Denied",
  settled: "Settled or withdrawn",
  decided: "Decided, result unclear",
  pending: "Pending",
} as const;

export type Outcome = keyof typeof OUTCOMES;

const PLAINTIFF = "plaintiffs?|prosecution|petitioners?|appellants?|claimants?|commonwealth|state";
const DEFENDANT = "defendants?|defen[cs]e|respondents?|appellees?|accused";
const WINS = "in favou?r of|(?:finds?|found|rules?|ruled) for|judge?ment (?:is )?(?:entered )?(?:for|in favou?r of)";

/** The part of a Decision that decides: its last "Decision", "Verdict" or "Sentence" section, or its end. */
export function decidingText(nodes: BbNode[]): string {
  const text = plainText(nodes);
  const heading = [...text.matchAll(/\n\s*(?:[IVX]+\.\s*)?(?:the\s+)?(decision|verdict|sentence|sentencing|ruling|conclusion|judge?ment)\b[^\n]{0,30}\n/gi)].at(-1);
  const deciding = heading ? text.slice(heading.index) : text.slice(-900);
  return deciding.replace(/\s+/g, " ").trim();
}

const nameRegex = (names: string[]) =>
  names.length ? new RegExp(`(?:${WINS}) (?:the )?(?:${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i") : null;

/**
 * Reads who won from a Decision's deciding text, then falls back to the
 * thread prefix, such as "Lawsuit: Dismissed" or "Appeal: Denied".
 */
export function detectOutcome(
  deciding: string | null,
  prefix: string | null,
  parties: { plaintiffs: string[]; defendants: string[] },
  isAppeal: boolean,
): Outcome {
  if (deciding) {
    const text = deciding.toLowerCase();
    const notGuilty = /\bnot guilty\b/.test(text);
    const guilty = /(?<!not )\bguilty\b/.test(text.replace(/not guilty/g, ""));
    if (notGuilty && guilty) return "mixed";
    if (guilty) return "guilty";
    if (notGuilty) return "not_guilty";

    const winner = (side: string) => new RegExp(`(?:${WINS}) (?:the )?(?:${side})\\b`).test(text);
    const ordersDefendant = /\b(?:the )?defendants? (?:is |are |shall be |must be )?(?:hereby )?(?:required|ordered|liable|sentenced|to pay|shall pay|must pay)/.test(text);
    const forPlaintiff = winner(PLAINTIFF) || ordersDefendant || Boolean(nameRegex(parties.plaintiffs)?.test(deciding));
    const forDefendant = winner(DEFENDANT) || Boolean(nameRegex(parties.defendants)?.test(deciding));
    if (forPlaintiff && !forDefendant) return "plaintiff";
    if (forDefendant && !forPlaintiff) return "defendant";

    if (isAppeal && /\b(revers|overturn|vacate)/.test(text)) return "reversed";
    if (isAppeal && /\bremand/.test(text)) return "remanded";
    if (isAppeal && /\baffirm|\bupheld\b|\buphold/.test(text)) return "affirmed";
    if (/\bdismiss/.test(text)) return "dismissed";
    if (/\b(settle|withdrawn|nolle prosequi)/.test(text)) return "settled";
    if (/\b(expunge(?:d|ment)? (?:is |has been )?(?:granted|approved)|request (?:is |has been )?granted|is hereby granted|petition (?:is )?granted)/.test(text)) return "granted";
    if (/\b(request|petition|appeal) (?:is |has been )?(?:hereby )?denied/.test(text)) return "denied";
  }

  const status = (prefix ?? "").toLowerCase();
  if (/dismiss/.test(status)) return "dismissed";
  if (/(granted|accepted)$/.test(status)) return "granted";
  if (/denied$/.test(status)) return "denied";
  return deciding ? "decided" : "pending";
}

/** Money and jail time a Decision orders, as short phrases such as "$5,000 in compensatory damages". */
export function detectAwards(deciding: string): string[] {
  const phrases = deciding
    .split(/(?<=[.;:])\s+|\s+-\s+|\s+(?=\(?[a-z0-9]\)\s)|\s+(?=\d+\.\s)/i)
    .map((part) => part.trim().replace(/^(?:[-•*]|\(?[a-z0-9]{1,3}[.)])\s+/i, ""))
    .filter((part) => /\$\s?\d|\d[\d,.]*\s*(?:dollars|R\$|coins)\b|\b\d+\s*(?:minutes?|hours?|days?)\b.*\b(?:jail|prison|imprison)|\b(?:jail|prison)\b.*\b\d+\s*(?:minutes?|hours?|days?)\b/i.test(part))
    .map((part) => (part.length > 140 ? `${part.slice(0, 139)}…` : part));
  return [...new Set(phrases)].slice(0, 8);
}

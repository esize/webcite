import { isRed, parseColor } from "./colors";
import type { BbNode } from "./parse";

export type MarkMeaning = "likely_emphasis" | "likely_removal" | "unclear";

export type MarkContext = {
  /** Amendment threads and replies to legislation, where red marks removals. */
  isAmendmentMaterial: boolean;
};

export const MARK_LABELS: Record<MarkMeaning, string> = {
  likely_removal: "Marked in red, likely removal",
  likely_emphasis: "Red text, likely emphasis",
  unclear: "Red text, meaning unclear",
};

const STATUS_WORDS =
  /^(aye|nay|yea|yes|no|abstain|present|approved?|den(y|ied)|rejected|passed|failed|granted|sustained|overruled|vetoed|signed|repealed|rescinded|redundant|withdrawn|accepted|dismissed|guilty|not guilty)[.!:]?$/i;

/** Explains red text using only the line it appears on. */
export function interpretRed(
  redText: string,
  lineText: string,
  isStruck: boolean,
  context: MarkContext,
): { meaning: MarkMeaning; rule: string } {
  const red = redText.trim();
  const isWholeLine = red === lineText.trim();
  const words = red.split(/\s+/).filter(Boolean).length;

  if (STATUS_WORDS.test(red)) return { meaning: "likely_emphasis", rule: "status word" };
  if (isWholeLine && words <= 6 && !/[.;,]$/.test(red) && !isStruck) {
    return { meaning: "likely_emphasis", rule: "short heading" };
  }
  if (context.isAmendmentMaterial) {
    return { meaning: "likely_removal", rule: "amendment material" };
  }
  return { meaning: "unclear", rule: "no matching rule" };
}

export function isRedTag(node: BbNode): boolean {
  if (node.type !== "tag") return false;
  return node.name === "red" || (node.name === "color" && isRed(parseColor(node.option)));
}

export function hasStrike(nodes: BbNode[]): boolean {
  return nodes.some(
    (node) => node.type === "tag" && (node.name === "s" || hasStrike(node.children)),
  );
}


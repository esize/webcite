import { createHash } from "node:crypto";
import { labelPassages } from "./labels";
import { parseBbCode } from "./parse";
import { passages, segment } from "./segment";

export type PassageRecord = { ordinal: number; label: string | null; textHash: string };

export function hashPassageText(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

export function passageRecords(message: string, withLabels: boolean): PassageRecord[] {
  const items = passages(segment(parseBbCode(message)));
  const labels = withLabels ? labelPassages(items.map((item) => item.text)) : [];
  return items.map((item, index) => ({
    ordinal: item.ordinal,
    label: labels[index] ?? null,
    textHash: hashPassageText(item.text),
  }));
}

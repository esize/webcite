import { hashPassageText } from "@/bbcode/records";
import type { PassageSegment } from "@/bbcode/segment";

export type StoredPassage = { passageId: number; ordinal: number; textHash: string };

export const passageAnchor = (passageId: number) => `p${passageId}`;

/**
 * Matches displayed passages to saved IDs. A passage only gets an ID if its
 * text matches, so a parser change can never move an ID to different text.
 */
export function anchorMap(items: PassageSegment[], stored: StoredPassage[]) {
  const byOrdinal = new Map(stored.map((passage) => [passage.ordinal, passage]));
  const unused = new Map<string, StoredPassage[]>();
  for (const passage of stored) {
    unused.set(passage.textHash, [...(unused.get(passage.textHash) ?? []), passage]);
  }
  const take = (passage: StoredPassage) => {
    const list = unused.get(passage.textHash)!;
    list.splice(list.indexOf(passage), 1);
  };

  const anchors = new Map<number, string>();
  const pending: [number, string][] = [];
  for (const item of items) {
    const hash = hashPassageText(item.text);
    const sameOrdinal = byOrdinal.get(item.ordinal);
    if (sameOrdinal?.textHash === hash && unused.get(hash)?.includes(sameOrdinal)) {
      take(sameOrdinal);
      anchors.set(item.ordinal, passageAnchor(sameOrdinal.passageId));
    } else {
      pending.push([item.ordinal, hash]);
    }
  }
  for (const [ordinal, hash] of pending) {
    const match = unused.get(hash)?.[0];
    if (!match) continue;
    take(match);
    anchors.set(ordinal, passageAnchor(match.passageId));
  }
  return anchors;
}

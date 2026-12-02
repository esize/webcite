import { createHash } from "node:crypto";

export type ChunkPassage = { postId: number; passageId: number; label: string | null; text: string };
export type Chunk = { postId: number; passageId: number; section: string | null; body: string; bodyHash: string };

/** Sections stay under this many words; longer ones are split. */
const MAX_WORDS = 450;

/** "Part II § 3(1)(a)" belongs to section "Part II § 3"; a part heading is its own section. */
export const sectionOf = (label: string | null) => label?.replace(/(§ \d+[a-z]?).*$/i, "$1") ?? null;

/**
 * Groups a document's passages, in order, into sections to embed. Each
 * starts with the document's title and section label, so it reads on its own.
 * Posts without section labels are split into pieces of similar length.
 */
export function buildChunks(title: string, passages: ChunkPassage[]): Chunk[] {
  type Draft = { postId: number; section: string | null; ids: number[]; texts: string[]; words: number };
  const drafts: Draft[] = [];
  let current: Draft | undefined;
  for (const passage of passages) {
    const section = sectionOf(passage.label);
    const words = passage.text.split(/\s+/).length;
    const isSameSection = current && current.postId === passage.postId && current.section === section;
    if (!current || !isSameSection || current.words + words > MAX_WORDS) {
      current = { postId: passage.postId, section, ids: [], texts: [], words: 0 };
      drafts.push(current);
    }
    current.ids.push(passage.passageId);
    current.texts.push(passage.text);
    current.words += words;
  }
  return drafts.map((draft) => {
    const body = [title, draft.section, draft.texts.join("\n")].filter(Boolean).join("\n");
    return {
      postId: draft.postId,
      passageId: draft.ids[0],
      section: draft.section,
      body,
      bodyHash: createHash("sha256").update(body).digest("hex"),
    };
  });
}

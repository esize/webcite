"use server";

import { requireReader } from "@/auth/access";
import { collectionOf } from "@/content/browse";
import { describeThread } from "@/content/describe";
import { searchDocuments } from "@/content/search";
import { getDb } from "@/db/client";
import { recordUsage } from "@/usage/store";

const LIMIT = 8;
const QUICK_SEARCH = "quick";

export type Suggestion = {
  threadId: number;
  title: string;
  href: string;
  /** The Browse collection, for its icon and colour. */
  collection: string;
  /** "Federal Court · Lawsuit: Dismissed", "Legislation · Repealed" and so on. */
  detail: string;
  /** A few words around a match in the text, when the title didn't match. */
  excerpt: string | null;
};

/** Counts a search finished in the palette by opening a suggestion. Suggestions themselves load as the Reader types, so aren't counted. */
export async function recordQuickSearch() {
  const viewer = await requireReader();
  await recordUsage(getDb(), viewer.userId, "search", QUICK_SEARCH);
}

/** Documents for the search palette: case numbers and titles first, then text, by keyword only. */
export async function suggest(text: string): Promise<Suggestion[]> {
  await requireReader();
  const query = text.trim().slice(0, 200);
  if (query.length < 2) return [];
  const result = await searchDocuments(getDb(), { query });
  const seen = new Set<number>();
  return [...result.hits, ...result.similar]
    .filter((hit) => !seen.has(hit.threadId) && seen.add(hit.threadId))
    .slice(0, LIMIT)
    .map((hit) => {
      const info = describeThread(hit);
      const inText = hit.matchedIn !== "title" && hit.matchedIn !== "citation";
      const excerpt = inText ? hit.excerpt.map((part) => part.text).join("").replace(/\s+/g, " ").trim().slice(0, 140) : "";
      return {
        threadId: hit.threadId,
        title: hit.title,
        href: hit.passageId && inText ? `/threads/${hit.threadId}#p${hit.passageId}` : `/threads/${hit.threadId}`,
        collection: collectionOf(hit.nodeId) ?? "all",
        detail: [info.court ?? info.kindLabel, hit.prefix].filter(Boolean).join(" · "),
        excerpt: excerpt || null,
      };
    });
}

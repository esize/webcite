import type { JSONContent } from "@tiptap/core";
import { and, inArray, isNull } from "drizzle-orm";
import { readCitation } from "@/content/claims";
import { displayedStatus, displayedTitle } from "@/content/titles";
import type { Db } from "@/db/client";
import { posts, threads } from "@/db/schema";
import { emptyFields } from "./fields";

/** A cited document that is no longer law. */
export type RepealedCitation = { url: string; title: string; status: string };

/** Forum links in a Draft, which is how it cites documents. */
export function linkedUrls(node: JSONContent): string[] {
  const own = (node.marks ?? []).flatMap((mark) => (mark.type === "link" && typeof mark.attrs?.href === "string" ? [mark.attrs.href] : []));
  return [...new Set([...own, ...(node.content ?? []).flatMap(linkedUrls)])];
}

const NOT_LAW = /\b(repealed|rescinded)\b/i;

/** The Draft's citations to documents whose status says they were repealed or rescinded. */
export async function repealedCitations(db: Db, urls: string[]): Promise<RepealedCitation[]> {
  const links = urls.slice(0, 200).map((url) => readCitation(url, ""));
  const threadIds = links.flatMap((link) => (link.threadId ? [link.threadId] : []));
  const postIds = links.flatMap((link) => (link.postId ? [link.postId] : []));
  if (threadIds.length === 0 && postIds.length === 0) return [];
  const postRows = postIds.length
    ? await db
        .select({ postId: posts.postId, threadId: posts.threadId })
        .from(posts)
        .where(and(inArray(posts.postId, postIds), isNull(posts.hiddenAt)))
    : [];
  const threadOfPost = new Map(postRows.map((row) => [row.postId, row.threadId]));
  const ids = [...new Set([...threadIds, ...threadOfPost.values()])];
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      threadId: threads.threadId,
      title: displayedTitle(threads.threadId, threads.title),
      status: displayedStatus(threads.threadId, threads.prefix),
    })
    .from(threads)
    .where(and(inArray(threads.threadId, ids), isNull(threads.hiddenAt)));
  const byThread = new Map(rows.map((row) => [row.threadId, row]));
  return links.flatMap((link) => {
    const threadId = link.threadId ?? (link.postId ? threadOfPost.get(link.postId) : undefined);
    const row = threadId ? byThread.get(threadId) : undefined;
    return row?.status && NOT_LAW.test(row.status) ? [{ url: link.url, title: row.title, status: row.status }] : [];
  });
}

export type DraftProblems = { emptyFields: string[]; repealed: RepealedCitation[] };

/** What to warn about before a Draft is copied. `repealed` holds the last citation check's findings. */
export function draftProblems(doc: JSONContent, repealed: RepealedCitation[]): DraftProblems {
  const urls = new Set(linkedUrls(doc));
  return { emptyFields: emptyFields(doc), repealed: repealed.filter((item) => urls.has(item.url)) };
}

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { hasVerdict } from "@/bbcode/decisions";
import { parseBbCode } from "@/bbcode/parse";
import { hashPassageText } from "@/bbcode/records";
import { passages as passageItems, segment } from "@/bbcode/segment";
import type { Db } from "@/db/client";
import { passages, posts, postVersions, searchEntries, threads } from "@/db/schema";

type Executor = Pick<Db, "delete" | "insert" | "select" | "selectDistinctOn">;

/**
 * Replaces a thread's search entries with its latest visible text. Hidden
 * threads and posts are left out, so removals drop out of search at once.
 */
export async function indexThread(db: Executor, threadId: number, isCourt: boolean) {
  await db.delete(searchEntries).where(eq(searchEntries.threadId, threadId));

  const [thread] = await db
    .select()
    .from(threads)
    .where(and(eq(threads.threadId, threadId), isNull(threads.hiddenAt)));
  if (!thread) return;

  const visible = await db
    .select({ postId: posts.postId })
    .from(posts)
    .where(and(eq(posts.threadId, threadId), isNull(posts.hiddenAt)));
  const postIds = visible.map((post) => post.postId);
  const versions = postIds.length
    ? await db
        .selectDistinctOn([postVersions.postId], {
          postId: postVersions.postId,
          versionId: postVersions.versionId,
          message: postVersions.message,
        })
        .from(postVersions)
        .where(inArray(postVersions.postId, postIds))
        .orderBy(postVersions.postId, desc(postVersions.versionId))
    : [];
  const saved = versions.length
    ? await db
        .select()
        .from(passages)
        .where(inArray(passages.versionId, versions.map((version) => version.versionId)))
    : [];

  const entries: (typeof searchEntries.$inferInsert)[] = [
    {
      threadId,
      kind: "title",
      isPrimary: true,
      text: [thread.title, thread.prefix].filter(Boolean).join(" · "),
    },
  ];

  for (const version of versions) {
    const nodes = parseBbCode(version.message);
    const isPrimary = isCourt ? hasVerdict(nodes) : version.postId === thread.firstPostId;
    const byOrdinal = new Map(
      saved.filter((row) => row.versionId === version.versionId).map((row) => [row.ordinal, row]),
    );
    for (const item of passageItems(segment(nodes))) {
      const row = byOrdinal.get(item.ordinal);
      // Only passages with a saved ID are indexed, so results can link to them.
      if (!row || row.textHash !== hashPassageText(item.text)) continue;
      entries.push({
        threadId,
        postId: version.postId,
        passageId: row.passageId,
        kind: "passage",
        isPrimary,
        text: item.text,
      });
    }
  }

  for (let start = 0; start < entries.length; start += 1_000) {
    await db.insert(searchEntries).values(entries.slice(start, start + 1_000));
  }
}

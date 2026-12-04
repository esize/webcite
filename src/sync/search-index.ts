import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { hasVerdict } from "@/bbcode/decisions";
import { type BbNode, parseBbCode } from "@/bbcode/parse";
import { hashPassageText } from "@/bbcode/records";
import { passages as passageItems, segment } from "@/bbcode/segment";
import { loadCorrections, type ThreadCorrections } from "@/admin/corrections";
import type { Db } from "@/db/client";
import { describeCase, peopleWanted } from "@/content/cases";
import { loadPeople } from "@/content/load-people";
import { type CitedDocuments, citedIn } from "@/content/cited";
import { buildChunks, type ChunkPassage } from "@/search/chunks";
import { saveChunks } from "@/search/vectors";
import { ensureForumPeople } from "./people";
import { caseDetails, caseRoles, filingCitations, filings, passages, posts, postVersions, searchEntries, threads } from "@/db/schema";

type Executor = Pick<Db, "delete" | "insert" | "select" | "selectDistinctOn" | "update">;

/**
 * Replaces a thread's search entries with its latest visible text. Hidden
 * threads and posts are left out, so removals drop out of search at once.
 */
export async function indexThread(db: Executor, threadId: number, isCourt: boolean) {
  await db.delete(searchEntries).where(eq(searchEntries.threadId, threadId));
  await db.delete(filings).where(eq(filings.threadId, threadId));
  await db.delete(caseDetails).where(eq(caseDetails.threadId, threadId));
  await db.delete(caseRoles).where(eq(caseRoles.threadId, threadId));
  await db.delete(filingCitations).where(eq(filingCitations.threadId, threadId));

  const [thread] = await db
    .select()
    .from(threads)
    .where(and(eq(threads.threadId, threadId), isNull(threads.hiddenAt)));
  if (!thread) {
    await saveChunks(db, threadId, []);
    return;
  }

  const visible = await db
    .select({
      postId: posts.postId,
      authorId: posts.authorId,
      authorName: posts.authorName,
      position: posts.position,
      postedAt: posts.postedAt,
    })
    .from(posts)
    .where(and(eq(posts.threadId, threadId), isNull(posts.hiddenAt)))
    .orderBy(posts.position);
  if (isCourt) await ensureForumPeople(db, visible);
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

  const corrections = await loadCorrections(db, threadId);
  const title = corrections.title?.title ?? thread.title;
  const parsed = new Map(versions.map((version) => [version.postId, parseBbCode(version.message)]));
  const isDecision = (postId: number) => corrections.decisions.get(postId) ?? hasVerdict(parsed.get(postId) ?? []);
  const partyNames = isCourt ? await indexCase(db, thread, visible, parsed, corrections, isDecision) : [];
  if (!isCourt) {
    // A document's own text, not comments, is what cites other documents.
    const ownText = versions.filter(
      (version) => version.postId === thread.firstPostId || corrections.postRoles.get(version.postId) === "act_text",
    );
    await saveCitations(
      db,
      threadId,
      ownText.map((version) => [version.postId, citedIn(parsed.get(version.postId)!)]),
    );
  }

  const entries: (typeof searchEntries.$inferInsert)[] = [
    {
      threadId,
      kind: "title",
      isPrimary: true,
      // The forum title stays searchable when an admin corrects it, and Cases can be found by any name their people go by.
      text: [title, title === thread.title ? null : thread.title, thread.prefix, ...partyNames].filter(Boolean).join(" · "),
    },
  ];

  // The default search text, grouped into sections for searching by meaning.
  const primaryPassages: ChunkPassage[] = [];
  for (const version of versions) {
    const nodes = parsed.get(version.postId)!;
    const isPrimary = isCourt
      ? isDecision(version.postId)
      : version.postId === thread.firstPostId || corrections.postRoles.get(version.postId) === "act_text";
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
      if (isPrimary) primaryPassages.push({ postId: version.postId, passageId: row.passageId, label: row.label, text: item.text });
    }
  }

  for (let start = 0; start < entries.length; start += 1_000) {
    await db.insert(searchEntries).values(entries.slice(start, start + 1_000));
  }
  await saveChunks(db, threadId, buildChunks(title, primaryPassages));
}

/** Saves a Case's type, people and filings for search, and returns every name its people go by. */
async function indexCase(
  db: Executor,
  thread: typeof threads.$inferSelect,
  visible: { postId: number; authorId: number; authorName: string; position: number; postedAt: Date }[],
  parsed: Map<number, BbNode[]>,
  corrections: ThreadCorrections,
  isDecision: (postId: number) => boolean,
) {
  const casePosts = visible.flatMap((post) => {
    const nodes = parsed.get(post.postId);
    return nodes ? [{ ...post, nodes }] : [];
  });
  const decisionIds = new Set(casePosts.filter((post) => isDecision(post.postId)).map((post) => post.postId));
  const people = await loadPeople(db, peopleWanted(thread, casePosts[0]?.nodes, casePosts, corrections));
  const description = describeCase(thread, casePosts, corrections, decisionIds, people);
  await db.insert(caseDetails).values({
    threadId: thread.threadId,
    caseType: description.caseType,
    outcome: description.outcome,
    filedAt: description.filedAt,
    decidedAt: description.decidedAt,
    appealOfThreadId: description.appealOf?.threadId ?? null,
    appealOfPostId: description.appealOf?.postId ?? null,
    appealOfCaseNumber: description.appealOf?.caseNumber ?? null,
  });
  if (description.roles.length) {
    await db.insert(caseRoles).values(
      description.roles.map((item) => ({ threadId: thread.threadId, personId: item.person?.personId ?? null, name: item.name, role: item.role })),
    );
  }
  await saveCitations(db, thread.threadId, [...description.cited]);
  if (casePosts.length) {
    // A post that moved here from another Case keeps one row.
    await db.delete(filings).where(inArray(filings.postId, casePosts.map((post) => post.postId)));
    await db.insert(filings).values(
      casePosts.map((post) => {
        const filing = description.filings.get(post.postId)!;
        return {
          postId: post.postId,
          threadId: thread.threadId,
          type: filing.type,
          detail: filing.detail,
          side: filing.side,
          answersPostId: description.links.answers.get(post.postId) ?? null,
          result: description.links.results.get(post.postId)?.result ?? null,
        };
      }),
    );
  }
  return [...new Set(description.roles.flatMap((item) => (item.person ? [item.person.displayName, ...item.person.aliases] : [item.name])))];
}

/** Saves what each post cites, for the Citator. */
async function saveCitations(db: Executor, threadId: number, cited: [number, CitedDocuments][]) {
  const rows = cited.flatMap(([postId, found]) => [
    ...found.links.map((link) => ({ threadId, postId, citedThreadId: link.threadId, citedPostId: link.postId })),
    ...found.caseNumbers.map((caseNumber) => ({ threadId, postId, caseNumber })),
  ]);
  for (let start = 0; start < rows.length; start += 1_000) {
    await db.insert(filingCitations).values(rows.slice(start, start + 1_000));
  }
}

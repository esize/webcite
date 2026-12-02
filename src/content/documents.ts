import { and, asc, count, desc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { connection } from "next/server";
import { loadCorrections } from "@/admin/corrections";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { attachments, caseDetails, passages, posts, postVersions, removedItems, threads } from "@/db/schema";
import { APPROVED_SCOPE } from "@/sync/scope";
import type { Citation } from "./claims";
import { caseNumbersIn } from "./cited";
import { parseBbCode } from "@/bbcode/parse";
import { passages as passageItems, segment } from "@/bbcode/segment";
import { anchorMap } from "./anchors";
import { forumTargets, type InternalLinks, type Section } from "./internal-links";
import { displayedTitle } from "./titles";

export type LoadedPost = {
  postId: number;
  position: number;
  authorId: number;
  authorName: string;
  postedAt: Date;
  editedAt: Date | null;
  versionId: number;
  message: string;
  firstSeenAt: Date;
  versionCount: number;
  passages: { passageId: number; ordinal: number; textHash: string; label: string | null }[];
};

async function wasRemoved(kind: "post" | "thread", itemId: number) {
  const [row] = await getDb()
    .select({ itemId: removedItems.itemId })
    .from(removedItems)
    .where(and(eq(removedItems.kind, kind), eq(removedItems.itemId, itemId)));
  return Boolean(row);
}

async function loadPassages(versionIds: number[]) {
  if (versionIds.length === 0) return new Map<number, LoadedPost["passages"]>();
  const rows = await getDb()
    .select({
      versionId: passages.versionId,
      passageId: passages.passageId,
      ordinal: passages.ordinal,
      textHash: passages.textHash,
      label: passages.label,
    })
    .from(passages)
    .where(inArray(passages.versionId, versionIds));

  const byVersion = new Map<number, LoadedPost["passages"]>();
  for (const { versionId, ...passage } of rows) {
    byVersion.set(versionId, [...(byVersion.get(versionId) ?? []), passage]);
  }
  return byVersion;
}

export async function loadThread(threadId: number) {
  await connection();
  await requireReader();
  const db = getDb();

  const [thread] = await db.select().from(threads).where(eq(threads.threadId, threadId));
  if (!thread) {
    return (await wasRemoved("thread", threadId))
      ? ({ status: "removed" } as const)
      : ({ status: "missing" } as const);
  }
  if (thread.hiddenAt) return { status: "removed" } as const;

  const visiblePosts = await db
    .select()
    .from(posts)
    .where(and(eq(posts.threadId, threadId), isNull(posts.hiddenAt)))
    .orderBy(asc(posts.position), asc(posts.postId));
  const postIds = visiblePosts.map((post) => post.postId);

  const latest = postIds.length
    ? await db
        .selectDistinctOn([postVersions.postId])
        .from(postVersions)
        .where(inArray(postVersions.postId, postIds))
        .orderBy(postVersions.postId, desc(postVersions.versionId))
    : [];
  const counts = postIds.length
    ? await db
        .select({ postId: postVersions.postId, versions: count() })
        .from(postVersions)
        .where(inArray(postVersions.postId, postIds))
        .groupBy(postVersions.postId)
    : [];
  const passagesByVersion = await loadPassages(latest.map((version) => version.versionId));

  const versionByPost = new Map(latest.map((version) => [version.postId, version]));
  const countByPost = new Map(counts.map((row) => [row.postId, row.versions]));
  const loaded: LoadedPost[] = visiblePosts.flatMap((post) => {
    const version = versionByPost.get(post.postId);
    if (!version) return [];
    return [
      {
        postId: post.postId,
        position: post.position,
        authorId: post.authorId,
        authorName: post.authorName,
        postedAt: post.postedAt,
        editedAt: post.editedAt,
        versionId: version.versionId,
        message: version.message,
        firstSeenAt: version.firstSeenAt,
        versionCount: countByPost.get(post.postId) ?? 1,
        passages: passagesByVersion.get(version.versionId) ?? [],
      },
    ];
  });

  // Every attachment's filename, so images can load from the forum; stored copies are served by Webcite.
  const files = postIds.length
    ? await db
        .select({ attachmentId: attachments.attachmentId, filename: attachments.filename, fileStatus: attachments.fileStatus })
        .from(attachments)
        .where(and(inArray(attachments.postId, postIds), isNull(attachments.hiddenAt)))
    : [];
  const attachmentFiles = new Map(
    files.map((row) => [
      row.attachmentId,
      {
        filename: row.filename,
        looksLikeImage: /\.(png|jpe?g|gif|webp)$/i.test(row.filename),
        isStored: row.fileStatus === "stored",
      },
    ]),
  );

  const corrections = await loadCorrections(db, threadId);
  const corrected = { ...thread, forumTitle: thread.title, title: corrections.title?.title ?? thread.title };

  const internalLinks = await loadInternalLinks(loaded.map((post) => post.message));

  return { status: "ok", thread: corrected, posts: loaded, attachmentFiles, corrections, internalLinks } as const;
}

/**
 * The passages of cited documents that aren't Cases, such as Acts, the
 * Constitution and Court Rules, so links can go to the section they name.
 */
async function loadSections(threadIds: number[]): Promise<Map<number, Section[]>> {
  const courtNodes = [...APPROVED_SCOPE.forums].filter(([, kind]) => kind === "court").map(([nodeId]) => nodeId);
  if (threadIds.length === 0) return new Map();
  const db = getDb();
  const rows = await db
    .selectDistinctOn([postVersions.postId], {
      threadId: posts.threadId,
      position: posts.position,
      postId: posts.postId,
      versionId: postVersions.versionId,
      message: postVersions.message,
    })
    .from(postVersions)
    .innerJoin(posts, eq(posts.postId, postVersions.postId))
    .innerJoin(threads, eq(threads.threadId, posts.threadId))
    .where(and(inArray(posts.threadId, threadIds), isNull(posts.hiddenAt), notInArray(threads.nodeId, courtNodes)))
    .orderBy(postVersions.postId, desc(postVersions.versionId));
  const stored = await loadPassages(rows.map((row) => row.versionId));

  const sections = new Map<number, Section[]>();
  // Earlier posts first, so an Act's enacted text wins over later amendments.
  for (const row of rows.toSorted((a, b) => a.position - b.position)) {
    const items = passageItems(segment(parseBbCode(row.message)));
    const saved = stored.get(row.versionId) ?? [];
    const anchors = anchorMap(items, saved);
    const labels = new Map(saved.map((passage) => [`p${passage.passageId}`, passage.label]));
    const found = items.flatMap((item) => {
      const anchor = anchors.get(item.ordinal);
      return anchor ? [{ anchor, label: labels.get(anchor) ?? null, lead: item.text.slice(0, 40) }] : [];
    });
    sections.set(row.threadId, [...(sections.get(row.threadId) ?? []), ...found]);
  }
  return sections;
}

/** Webcite pages for the forum threads and posts these posts link to or quote, where Webcite has them. */
async function loadInternalLinks(messages: string[]): Promise<InternalLinks> {
  const { threadIds, postIds } = forumTargets(messages);
  const db = getDb();
  const [threadRows, postRows, caseNumbers] = await Promise.all([
    threadIds.length
      ? db
          .select({ threadId: threads.threadId })
          .from(threads)
          .where(and(inArray(threads.threadId, threadIds), isNull(threads.hiddenAt)))
      : [],
    postIds.length
      ? db
          .select({ postId: posts.postId, threadId: posts.threadId, firstPostId: threads.firstPostId })
          .from(posts)
          .innerJoin(threads, eq(threads.threadId, posts.threadId))
          .where(and(inArray(posts.postId, postIds), isNull(posts.hiddenAt), isNull(threads.hiddenAt)))
      : [],
    resolveCaseNumbers([...new Set(messages.flatMap(caseNumbersIn))]),
  ]);
  return {
    caseNumbers: new Map([...caseNumbers].flatMap(([number, matches]) => (matches.length === 1 ? [[number, `/threads/${matches[0].threadId}`]] : []))),
    sections: await loadSections(threadRows.map((row) => row.threadId)),
    threads: new Map(threadRows.map((row) => [row.threadId, `/threads/${row.threadId}`])),
    posts: new Map(
      postRows.map((row) => [
        row.postId,
        row.postId === row.firstPostId ? `/threads/${row.threadId}` : `/threads/${row.threadId}#post-${row.postId}`,
      ]),
    ),
  };
}

/** An appeal's title names the Case it appeals, so it doesn't use that case number itself. */
const appealsNumber = (number: string) => sql`exists (
  select 1 from ${caseDetails} cd where cd.thread_id = ${threads.threadId} and cd.appeal_of_case_number = ${number}
)`;

/** How many visible Cases use this case number in their title, not counting appeals of it. */
export async function countCaseNumber(number: string) {
  const [, year, court, digits] = /\[(\d{4})\] (\w+) (\d+)/.exec(number) ?? [];
  if (!year) return 0;
  const pattern = `\\[${year}\\]\\s*${court}\\s*0*${digits}(?![0-9])`;
  return getDb().$count(
    threads,
    and(
      isNull(threads.hiddenAt),
      sql`${displayedTitle(threads.threadId, threads.title)} ~* ${pattern}`,
      sql`not ${appealsNumber(number)}`,
    ),
  );
}

export async function loadVersion(postId: number, versionId: number) {
  await connection();
  await requireReader();
  const db = getDb();

  const [row] = await db
    .select({ post: posts, thread: threads, version: postVersions })
    .from(postVersions)
    .innerJoin(posts, eq(posts.postId, postVersions.postId))
    .innerJoin(threads, eq(threads.threadId, posts.threadId))
    .where(and(eq(postVersions.versionId, versionId), eq(postVersions.postId, postId)));

  if (!row) {
    return (await wasRemoved("post", postId))
      ? ({ status: "removed" } as const)
      : ({ status: "missing" } as const);
  }
  if (row.post.hiddenAt || row.thread.hiddenAt) return { status: "removed" } as const;

  const versions = await db
    .select({ versionId: postVersions.versionId, firstSeenAt: postVersions.firstSeenAt })
    .from(postVersions)
    .where(eq(postVersions.postId, postId))
    .orderBy(desc(postVersions.versionId));
  const passagesByVersion = await loadPassages([versionId]);

  return {
    status: "ok",
    ...row,
    versions,
    isLatest: versions[0].versionId === versionId,
    passages: passagesByVersion.get(versionId) ?? [],
    internalLinks: await loadInternalLinks([row.version.message]),
  } as const;
}

export async function loadBrowse(kind: string, page: number, pageSize = 100) {
  await connection();
  await requireReader();
  const nodeIds = [...APPROVED_SCOPE.forums]
    .filter(([, forumKind]) => forumKind === kind)
    .map(([nodeId]) => nodeId);
  if (nodeIds.length === 0) return null;

  const where = and(inArray(threads.nodeId, nodeIds), isNull(threads.hiddenAt));
  const db = getDb();
  const total = await db.$count(threads, where);
  const rows = await db
    .select({
      threadId: threads.threadId,
      nodeId: threads.nodeId,
      title: displayedTitle(threads.threadId, threads.title),
      prefix: threads.prefix,
      postedAt: threads.postedAt,
    })
    .from(threads)
    .where(where)
    .orderBy(desc(threads.postedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { total, rows };
}

export type ResolvedCitation = { threadId: number; postId: number | null; title: string };

/** Finds which cited forum threads and posts Webcite has, keyed by link URL. */
export async function resolveCitations(citations: Citation[]): Promise<Map<string, ResolvedCitation>> {
  const threadIds = [...new Set(citations.flatMap((citation) => (citation.threadId ? [citation.threadId] : [])))];
  const postIds = [...new Set(citations.flatMap((citation) => (citation.postId ? [citation.postId] : [])))];
  const db = getDb();
  const [threadRows, postRows] = await Promise.all([
    threadIds.length
      ? db
          .select({ threadId: threads.threadId, title: displayedTitle(threads.threadId, threads.title) })
          .from(threads)
          .where(and(inArray(threads.threadId, threadIds), isNull(threads.hiddenAt)))
      : [],
    postIds.length
      ? db
          .select({ postId: posts.postId, threadId: threads.threadId, title: displayedTitle(threads.threadId, threads.title) })
          .from(posts)
          .innerJoin(threads, eq(threads.threadId, posts.threadId))
          .where(and(inArray(posts.postId, postIds), isNull(posts.hiddenAt), isNull(threads.hiddenAt)))
      : [],
  ]);
  const byThread = new Map(threadRows.map((row) => [row.threadId, row]));
  const byPost = new Map(postRows.map((row) => [row.postId, row]));
  const resolved = new Map<string, ResolvedCitation>();
  for (const citation of citations) {
    const thread = citation.threadId ? byThread.get(citation.threadId) : undefined;
    const post = citation.postId ? byPost.get(citation.postId) : undefined;
    if (thread) resolved.set(citation.url, { threadId: thread.threadId, postId: null, title: thread.title });
    else if (post) resolved.set(citation.url, { threadId: post.threadId, postId: post.postId, title: post.title });
  }
  return resolved;
}

export type CaseMatch = { threadId: number; title: string };

/** Visible Cases whose titles use each case number, such as "[2025] FCR 47". */
export async function resolveCaseNumbers(numbers: string[]): Promise<Map<string, CaseMatch[]>> {
  const result = new Map<string, CaseMatch[]>();
  if (numbers.length === 0) return result;
  const courtNodes = [...APPROVED_SCOPE.forums].filter(([, kind]) => kind === "court").map(([nodeId]) => nodeId);
  const title = displayedTitle(threads.threadId, threads.title);
  const rows = await getDb().execute<{ thread_id: number; title: string; appeal_of: string | null }>(sql`
    select ${threads.threadId} as thread_id, ${title} as title,
      (select cd.appeal_of_case_number from ${caseDetails} cd where cd.thread_id = ${threads.threadId}) as appeal_of
    from ${threads}
    where ${threads.hiddenAt} is null and ${threads.nodeId} in ${courtNodes}
      and ${title} ~* '\\[\\d{4}\\]\\s*(SCR|FCR|DCR)\\s*\\d+'
  `);
  const wanted = new Set(numbers);
  for (const row of rows) {
    for (const number of caseNumbersIn(row.title)) {
      if (!wanted.has(number) || number === row.appeal_of) continue;
      result.set(number, [...(result.get(number) ?? []), { threadId: row.thread_id, title: row.title }]);
    }
  }
  return result;
}

/** Appeals that challenge this Case, by link or by one of its case numbers. */
export async function loadAppeals(threadId: number, title: string): Promise<CaseMatch[]> {
  const numbers = caseNumbersIn(title);
  const postIds = getDb().select({ postId: posts.postId }).from(posts).where(eq(posts.threadId, threadId));
  const rows = await getDb()
    .select({ threadId: threads.threadId, title: displayedTitle(threads.threadId, threads.title) })
    .from(caseDetails)
    .innerJoin(threads, eq(threads.threadId, caseDetails.threadId))
    .where(
      and(
        isNull(threads.hiddenAt),
        ne(threads.threadId, threadId),
        or(
          eq(caseDetails.appealOfThreadId, threadId),
          inArray(caseDetails.appealOfPostId, postIds),
          numbers.length ? inArray(caseDetails.appealOfCaseNumber, numbers) : undefined,
        ),
      ),
    );
  return rows;
}

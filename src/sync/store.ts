import { and, desc, eq, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import {
  attachments,
  passages,
  posts,
  postVersions,
  removedItems,
  searchEntries,
  threads,
} from "@/db/schema";
import { passageRecords } from "@/bbcode/records";
import type { ForumPost, ForumThread } from "@/xenforo/schemas";
import type { FileStore } from "./files";
import { APPROVED_SCOPE, usesSectionLabels } from "./scope";
import { indexThread } from "./search-index";

const HOUR_MS = 60 * 60 * 1000;
const CONFIRM_AFTER_MS = HOUR_MS;
export const DELETE_AFTER_MS = 30 * 24 * HOUR_MS;

type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Removable = { hiddenAt: PgColumn; removalConfirmedAt: PgColumn };

const VISIBLE = { hiddenAt: null, removalConfirmedAt: null };

/** Hides an item now, then confirms the removal on a later check. */
function removalUpdate(table: Removable, now: Date) {
  const time = now.toISOString();
  const confirmBefore = new Date(now.getTime() - CONFIRM_AFTER_MS).toISOString();

  return {
    hiddenAt: sql`coalesce(${table.hiddenAt}, ${time}::timestamptz)`,
    removalConfirmedAt: sql`case
      when ${table.removalConfirmedAt} is null
        and ${table.hiddenAt} <= ${confirmBefore}::timestamptz
      then ${time}::timestamptz
      else ${table.removalConfirmedAt}
    end`,
  };
}

async function forgetRemoval(
  tx: Transaction,
  kind: "attachment" | "post" | "thread",
  itemId: number,
) {
  await tx
    .delete(removedItems)
    .where(and(eq(removedItems.kind, kind), eq(removedItems.itemId, itemId)));
}

async function saveVersion(
  tx: Transaction,
  post: ForumPost,
  now: Date,
  withLabels: boolean,
) {
  const [latest] = await tx
    .select()
    .from(postVersions)
    .where(eq(postVersions.postId, post.postId))
    .orderBy(desc(postVersions.versionId))
    .limit(1);

  if (latest?.message === post.message) {
    await tx
      .update(postVersions)
      .set({ lastSeenAt: now })
      .where(eq(postVersions.versionId, latest.versionId));
    return;
  }

  const [version] = await tx
    .insert(postVersions)
    .values({
      postId: post.postId,
      message: post.message,
      firstSeenAt: now,
      lastSeenAt: now,
    })
    .returning({ versionId: postVersions.versionId });

  const records = passageRecords(post.message, withLabels);
  if (records.length) {
    await tx
      .insert(passages)
      .values(records.map((record) => ({ versionId: version.versionId, ...record })));
  }
}

async function saveAttachments(tx: Transaction, post: ForumPost, now: Date) {
  for (const { attachmentId, ...details } of post.attachments) {
    const values = { postId: post.postId, ...details, ...VISIBLE };
    await tx
      .insert(attachments)
      .values({ attachmentId, ...values })
      .onConflictDoUpdate({ target: attachments.attachmentId, set: values });
    await forgetRemoval(tx, "attachment", attachmentId);
  }

  const currentIds = post.attachments.map((item) => item.attachmentId);
  await tx
    .update(attachments)
    .set(removalUpdate(attachments, now))
    .where(
      and(
        eq(attachments.postId, post.postId),
        notInArray(attachments.attachmentId, currentIds),
      ),
    );
}

async function savePost(
  tx: Transaction,
  post: ForumPost,
  now: Date,
  withLabels: boolean,
) {
  const { postId } = post;
  const values = {
    threadId: post.threadId,
    position: post.position,
    authorId: post.authorId,
    authorName: post.authorName,
    postedAt: post.postedAt,
    editedAt: post.editedAt,
    checkedAt: now,
    ...VISIBLE,
  };

  await tx
    .insert(posts)
    .values({ postId, ...values })
    .onConflictDoUpdate({ target: posts.postId, set: values });
  await forgetRemoval(tx, "post", postId);
  await saveVersion(tx, post, now, withLabels);
  await saveAttachments(tx, post, now);
}

export type ThreadSnapshot = {
  thread: ForumThread;
  posts: ForumPost[];
  removedPostIds: number[];
  needsScopeReview: boolean;
  withSectionLabels: boolean;
  isCourt: boolean;
};

export async function saveThread(db: Db, snapshot: ThreadSnapshot, now: Date) {
  const { threadId, ...details } = snapshot.thread;
  const values = {
    ...details,
    needsScopeReview: snapshot.needsScopeReview,
    checkedAt: now,
    ...VISIBLE,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(threads)
      .values({ threadId, ...values })
      .onConflictDoUpdate({ target: threads.threadId, set: values });
    await forgetRemoval(tx, "thread", threadId);

    for (const post of snapshot.posts) {
      await savePost(tx, post, now, snapshot.withSectionLabels);
    }

    await tx
      .update(posts)
      .set({ ...removalUpdate(posts, now), checkedAt: now })
      .where(
        and(
          eq(posts.threadId, threadId),
          inArray(posts.postId, snapshot.removedPostIds),
        ),
      );

    await indexThread(tx, threadId, snapshot.isCourt);
  });
}

export async function hideThread(db: Db, threadId: number, now: Date) {
  await db.transaction(async (tx) => {
    await tx
      .update(threads)
      .set({ ...removalUpdate(threads, now), checkedAt: now })
      .where(eq(threads.threadId, threadId));
    await tx.delete(searchEntries).where(eq(searchEntries.threadId, threadId));
  });
}

export async function findThread(db: Db, threadId: number) {
  const [thread] = await db
    .select()
    .from(threads)
    .where(eq(threads.threadId, threadId));
  return thread;
}

/** Posts whose removal has not been confirmed yet. */
export async function unconfirmedPostIds(db: Db, threadId: number) {
  const rows = await db
    .select({ postId: posts.postId })
    .from(posts)
    .where(and(eq(posts.threadId, threadId), isNull(posts.removalConfirmedAt)));
  return rows.map((row) => row.postId);
}

export async function pendingAttachments(db: Db, threadId: number) {
  return db
    .select({
      attachmentId: attachments.attachmentId,
      fileSize: attachments.fileSize,
    })
    .from(attachments)
    .innerJoin(posts, eq(attachments.postId, posts.postId))
    .innerJoin(threads, eq(posts.threadId, threads.threadId))
    .where(
      and(
        eq(threads.threadId, threadId),
        eq(attachments.fileStatus, "pending"),
        isNull(attachments.hiddenAt),
        isNull(posts.hiddenAt),
        isNull(threads.hiddenAt),
      ),
    );
}

export async function setFileStatus(
  db: Db,
  attachmentId: number,
  fileStatus: "stored" | "too_large" | "unavailable",
) {
  await db
    .update(attachments)
    .set({ fileStatus })
    .where(eq(attachments.attachmentId, attachmentId));
}

/**
 * Deletes login records for people who have had no access for 30 days. Their
 * Discord ID stays in admin change history, as agreed.
 */
export async function deleteFormerMembers(db: Db, now: Date) {
  const cutoff = new Date(now.getTime() - DELETE_AFTER_MS).toISOString();
  await db.execute(sql`
    delete from auth_user u
    using auth_account a, member_access m
    where a.user_id = u.id and a.provider_id = 'discord' and m.discord_id = a.account_id
      and not m.is_reader and m.checked_at <= ${cutoff}::timestamptz
  `);
  await db.execute(sql`delete from member_access where not is_reader and checked_at <= ${cutoff}::timestamptz`);
}

/** Permanently deletes anything whose removal was confirmed 30 days ago. */
export async function deleteExpired(db: Db, files: FileStore, now: Date) {
  await deleteFormerMembers(db, now);
  const cutoff = new Date(now.getTime() - DELETE_AFTER_MS);

  const rows = await db
    .select({
      attachmentId: attachments.attachmentId,
      postId: posts.postId,
      threadId: threads.threadId,
      attachmentExpired: lte(attachments.removalConfirmedAt, cutoff),
      postExpired: lte(posts.removalConfirmedAt, cutoff),
      threadExpired: lte(threads.removalConfirmedAt, cutoff),
    })
    .from(threads)
    .leftJoin(posts, eq(posts.threadId, threads.threadId))
    .leftJoin(attachments, eq(attachments.postId, posts.postId))
    .where(
      sql`${lte(threads.removalConfirmedAt, cutoff)}
        or ${lte(posts.removalConfirmedAt, cutoff)}
        or ${lte(attachments.removalConfirmedAt, cutoff)}`,
    );

  const expired = {
    attachment: new Set<number>(),
    post: new Set<number>(),
    thread: new Set<number>(),
  };
  for (const row of rows) {
    if (row.threadExpired) expired.thread.add(row.threadId);
    if (row.postId && (row.threadExpired || row.postExpired)) {
      expired.post.add(row.postId);
    }
    // Every row matched because the attachment or something above it expired.
    if (row.attachmentId) expired.attachment.add(row.attachmentId);
  }

  // Files go first, so a failed run can safely try again.
  for (const attachmentId of expired.attachment) await files.remove(attachmentId);

  const notices = (["attachment", "post", "thread"] as const).flatMap((kind) =>
    [...expired[kind]].map((itemId) => ({ kind, itemId, deletedAt: now })),
  );
  if (notices.length === 0) return;

  await db.transaction(async (tx) => {
    for (const notice of notices) {
      await tx.insert(removedItems).values(notice).onConflictDoNothing();
    }
    await tx
      .delete(attachments)
      .where(inArray(attachments.attachmentId, [...expired.attachment]));
    await tx.delete(posts).where(inArray(posts.postId, [...expired.post]));
    await tx
      .delete(threads)
      .where(inArray(threads.threadId, [...expired.thread]));
  });
}

type Executor = Pick<Db, "select" | "update">;
type SavedVersion = { versionId: number; message: string; threadId: number; nodeId: number };

/** Updates saved passages' section labels where their text still matches, for when a thread's labelling changed. */
async function relabelVersions(db: Executor, versions: SavedVersion[]): Promise<number> {
  let changed = 0;
  for (const version of versions) {
    const records = passageRecords(version.message, usesSectionLabels(APPROVED_SCOPE, version));
    const byOrdinal = new Map(records.map((record) => [record.ordinal, record]));
    const saved = await db
      .select({ passageId: passages.passageId, ordinal: passages.ordinal, label: passages.label, textHash: passages.textHash })
      .from(passages)
      .where(eq(passages.versionId, version.versionId));
    for (const passage of saved) {
      const record = byOrdinal.get(passage.ordinal);
      if (!record || record.textHash !== passage.textHash || record.label === passage.label) continue;
      await db.update(passages).set({ label: record.label }).where(eq(passages.passageId, passage.passageId));
      changed += 1;
    }
  }
  return changed;
}

/** Relabels every saved version of one thread, then rebuilds its search entries. */
export async function relabelThread(tx: Transaction, threadId: number) {
  const versions = await tx
    .select({ versionId: postVersions.versionId, message: postVersions.message, threadId: threads.threadId, nodeId: threads.nodeId })
    .from(postVersions)
    .innerJoin(posts, eq(posts.postId, postVersions.postId))
    .innerJoin(threads, eq(threads.threadId, posts.threadId))
    .where(eq(threads.threadId, threadId));
  if (versions.length === 0) return;
  await relabelVersions(tx, versions);
  await indexThread(tx, threadId, APPROVED_SCOPE.forums.get(versions[0].nodeId) === "court");
}

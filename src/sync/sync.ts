import { and, desc, eq, inArray, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { syncRuns, threads } from "@/db/schema";
import type { ThreadOrder, XenForoClient } from "@/xenforo/client";
import {
  ItemUnavailableError,
  SyncStoppedError,
  type StopReason,
} from "@/xenforo/errors";
import type { ForumPost, ForumThread } from "@/xenforo/schemas";
import type { FileStore } from "./files";
import { withSyncLock } from "./lock";
import { checkScope, type SyncScope, usesSectionLabels } from "./scope";
import {
  deleteExpired,
  findThread,
  hideThread,
  pendingAttachments,
  saveThread,
  setFileStatus,
  unconfirmedPostIds,
} from "./store";

const HOUR_MS = 60 * 60 * 1000;
const RECENT_OVERLAP_MS = 2 * HOUR_MS;
const RESUME_WITHIN_MS = 24 * HOUR_MS;

export type SyncDeps = {
  db: Db;
  client: XenForoClient;
  scope: SyncScope;
  files: FileStore;
  attachments: { enabled: boolean; maxBytes: number };
  now?: () => Date;
  shouldStop?: () => boolean;
};

export type SyncKind = "full" | "recent" | "selected";

export type SyncResult =
  | { status: "busy" }
  | { status: "completed" }
  | { status: "stopped"; reason: StopReason; error?: unknown };

type ThreadPages = { thread: ForumThread; posts: ForumPost[]; notVisibleIds: number[] };

function createSync(deps: SyncDeps) {
  const { db, client, scope, files } = deps;
  const now = deps.now ?? (() => new Date());

  function checkStop() {
    if (deps.shouldStop?.()) throw new SyncStoppedError("paused");
  }

  /** Returns null only if the item is unavailable and the key still works. */
  async function readItem<T>(read: () => Promise<T>): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof ItemUnavailableError)) throw error;
      await client.verifyKey();
      return null;
    }
  }

  async function readThread(threadId: number): Promise<ThreadPages | null> {
    const posts = new Map<number, ForumPost>();
    const notVisibleIds = new Set<number>();

    for (let page = 1; ; page += 1) {
      const result = await readItem(() => client.getThreadPage(threadId, page));
      if (!result) return null;

      const { thread } = result;
      if (thread.threadId !== threadId) {
        throw new SyncStoppedError("unexpected_response", "different thread");
      }
      // Stop before reading more pages from a forum that is not approved.
      if (checkScope(scope, thread) === "outside") return null;

      for (const post of result.posts.visible) {
        if (post.threadId !== threadId) {
          throw new SyncStoppedError("unexpected_response", "different thread");
        }
        posts.set(post.postId, post);
      }
      for (const id of result.posts.notVisibleIds) notVisibleIds.add(id);

      if (page < result.lastPage) continue;

      // A post may change state between pages, so any hidden result wins.
      for (const id of notVisibleIds) posts.delete(id);
      return {
        thread,
        posts: [...posts.values()],
        notVisibleIds: [...notVisibleIds],
      };
    }
  }

  async function isInScope(threadId: number) {
    const thread = await readItem(() => client.getThread(threadId));
    if (!thread) return false;

    const result = checkScope(scope, thread);
    if (result !== "excluded_prefix") return result === "included";
    return Boolean(await findThread(db, threadId));
  }

  /** Looks up missing posts, because pages can shift while being read. */
  async function checkMissingPosts(threadId: number, pages: ThreadPages) {
    const returnedIds = new Set([
      ...pages.posts.map((post) => post.postId),
      ...pages.notVisibleIds,
    ]);
    const removedIds: number[] = [];
    const movedTo = new Set<number>();

    for (const postId of await unconfirmedPostIds(db, threadId)) {
      if (returnedIds.has(postId)) continue;
      checkStop();

      const post = await readItem(() => client.getPost(postId));
      if (post?.threadId === threadId) continue;

      if (post && (await isInScope(post.threadId))) {
        movedTo.add(post.threadId);
      } else {
        removedIds.push(postId);
      }
    }

    return { removedIds, movedTo };
  }

  async function downloadAttachments(threadId: number) {
    if (!deps.attachments.enabled) return;

    for (const { attachmentId, fileSize } of await pendingAttachments(
      db,
      threadId,
    )) {
      checkStop();
      const result = await readItem(() =>
        client.download(attachmentId, fileSize, deps.attachments.maxBytes),
      );

      if (result?.status === "ok") {
        await files.save(attachmentId, result.data);
        await setFileStatus(db, attachmentId, "stored");
      } else {
        await setFileStatus(db, attachmentId, result?.status ?? "unavailable");
      }
    }
  }

  async function syncThread(threadId: number) {
    const queue = new Set([threadId]);

    // Threads added while looping are checked too, but only once each.
    for (const currentId of queue) {
      checkStop();
      const tracked = Boolean(await findThread(db, currentId));
      const pages = await readThread(currentId);

      if (!pages) {
        await hideThread(db, currentId, now());
        continue;
      }

      const isExcluded = checkScope(scope, pages.thread) === "excluded_prefix";
      if (isExcluded && !tracked) continue;

      const { removedIds, movedTo } = await checkMissingPosts(currentId, pages);
      await saveThread(
        db,
        {
          thread: pages.thread,
          posts: pages.posts,
          removedPostIds: [...pages.notVisibleIds, ...removedIds],
          needsScopeReview: isExcluded,
          withSectionLabels: usesSectionLabels(scope, pages.thread),
          isCourt: scope.forums.get(pages.thread.nodeId) === "court",
        },
        now(),
      );
      await downloadAttachments(currentId);

      for (const id of movedTo) queue.add(id);
    }
  }

  async function* listForum(nodeId: number, order: ThreadOrder) {
    for (let page = 1; ; page += 1) {
      checkStop();
      const list = await client.listThreads(nodeId, page, order);

      for (const id of [
        ...list.threads.notVisibleIds,
        ...list.sticky.notVisibleIds,
      ]) {
        await hideThread(db, id, now());
      }

      yield {
        threads: list.threads.visible,
        all: [...list.sticky.visible, ...list.threads.visible],
      };
      if (page >= list.lastPage) return;
    }
  }

  async function needsRead(thread: ForumThread) {
    const result = checkScope(scope, thread);
    const stored = await findThread(db, thread.threadId);
    if (!stored) return result === "included";

    return (
      stored.hiddenAt !== null ||
      stored.nodeId !== thread.nodeId ||
      stored.title !== thread.title ||
      stored.prefix !== thread.prefix ||
      stored.replyCount !== thread.replyCount ||
      stored.lastPostId !== thread.lastPostId ||
      stored.lastPostAt.getTime() !== thread.lastPostAt.getTime()
    );
  }

  async function syncRecent(since: Date | null) {
    for (const nodeId of scope.forums.keys()) {
      for await (const page of listForum(nodeId, "recently_active")) {
        for (const thread of page.all) {
          if (await needsRead(thread)) await syncThread(thread.threadId);
        }

        const isOld = (thread: ForumThread) => since && thread.lastPostAt < since;
        if (page.threads.length > 0 && page.threads.every(isOld)) break;
      }
    }

    for (const threadId of scope.threads.keys()) await syncThread(threadId);
  }

  async function syncFull(startedAt: Date) {
    const isChecked = async (threadId: number) => {
      const stored = await findThread(db, threadId);
      return Boolean(stored && stored.checkedAt >= startedAt);
    };

    for (const nodeId of scope.forums.keys()) {
      for await (const page of listForum(nodeId, "oldest")) {
        for (const thread of page.all) {
          const stored = await findThread(db, thread.threadId);
          if (!stored && checkScope(scope, thread) !== "included") continue;
          if (!(await isChecked(thread.threadId))) {
            await syncThread(thread.threadId);
          }
        }
      }
    }

    for (const threadId of scope.threads.keys()) {
      if (!(await isChecked(threadId))) await syncThread(threadId);
    }

    // Anything left may have been deleted, hidden or moved.
    const unchecked = await db
      .select({ threadId: threads.threadId })
      .from(threads)
      .where(lt(threads.checkedAt, startedAt));
    for (const { threadId } of unchecked) {
      if (!(await isChecked(threadId))) await syncThread(threadId);
    }
  }

  return { syncFull, syncRecent, syncThread };
}

async function lastCompletedStart(db: Db): Promise<Date | null> {
  const [run] = await db
    .select({ startedAt: syncRuns.startedAt })
    .from(syncRuns)
    .where(
      and(
        inArray(syncRuns.kind, ["full", "recent"]),
        eq(syncRuns.status, "completed"),
      ),
    )
    .orderBy(desc(syncRuns.startedAt))
    .limit(1);
  return run?.startedAt ?? null;
}

async function startRun(db: Db, kind: SyncKind, now: Date) {
  const [latest] = await db
    .select()
    .from(syncRuns)
    .where(eq(syncRuns.kind, kind))
    .orderBy(desc(syncRuns.runId))
    .limit(1);

  const canResume =
    kind === "full" &&
    latest &&
    latest.status !== "completed" &&
    now.getTime() - latest.startedAt.getTime() < RESUME_WITHIN_MS;

  if (canResume) {
    await db
      .update(syncRuns)
      .set({ status: "running", stopReason: null, finishedAt: null })
      .where(eq(syncRuns.runId, latest.runId));
    return latest;
  }

  const [run] = await db
    .insert(syncRuns)
    .values({ kind, status: "running", startedAt: now })
    .returning();
  return run;
}

export async function runSync(
  deps: SyncDeps,
  kind: SyncKind,
  selectedThreadIds: number[] = [],
): Promise<SyncResult> {
  const { db, client } = deps;
  const now = deps.now ?? (() => new Date());

  const result = await withSyncLock(db, async (): Promise<SyncResult> => {
    const since = await lastCompletedStart(db);
    const run = await startRun(db, kind, now());
    const sync = createSync(deps);
    let outcome: SyncResult;

    try {
      await client.verifyKey();
      if (kind === "full") await sync.syncFull(run.startedAt);
      if (kind === "recent") {
        await sync.syncRecent(
          since && new Date(since.getTime() - RECENT_OVERLAP_MS),
        );
      }
      if (kind === "selected") {
        for (const threadId of selectedThreadIds) await sync.syncThread(threadId);
      }
      outcome = { status: "completed" };
    } catch (error) {
      outcome =
        error instanceof SyncStoppedError
          ? { status: "stopped", reason: error.reason }
          : { status: "stopped", reason: "internal_error", error };
    }

    await db
      .update(syncRuns)
      .set({
        status: outcome.status === "completed" ? "completed" : "stopped",
        stopReason: outcome.status === "stopped" ? outcome.reason : null,
        finishedAt: now(),
      })
      .where(eq(syncRuns.runId, run.runId));

    // Deletion deadlines still apply when the forum is unavailable.
    await deleteExpired(db, deps.files, now());
    return outcome;
  });

  return result ?? { status: "busy" };
}

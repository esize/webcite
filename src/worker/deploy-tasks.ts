import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { passageRecords } from "@/bbcode/records";
import { loadAddedDocuments } from "@/content/added-documents";
import type { Db } from "@/db/client";
import { addClaimFields } from "@/drafting/templates";
import { deployTasks, passages, posts, postVersions, threads } from "@/db/schema";
import { withSyncLock } from "@/sync/lock";
import { createOrganizations } from "@/sync/organizations";
import { APPROVED_SCOPE, usesSectionLabels } from "@/sync/scope";
import { indexThread } from "@/sync/search-index";
import { relabelThread } from "@/sync/store";
import { describeError, log } from "./log";

export type DeployTask = { name: string; run: (db: Db) => Promise<Record<string, number>> };

const BATCH = 500;
const OAKRIDGE_BUILDING_REGULATIONS = 10689;

/** Adds passages to versions saved before passages existed. */
async function backfillPassages(db: Db) {
  let lastId = 0;
  let versions = 0;
  let created = 0;
  for (;;) {
    const rows = await db
      .select({ versionId: postVersions.versionId, message: postVersions.message, threadId: threads.threadId, nodeId: threads.nodeId })
      .from(postVersions)
      .innerJoin(posts, eq(posts.postId, postVersions.postId))
      .innerJoin(threads, eq(threads.threadId, posts.threadId))
      .leftJoin(passages, eq(passages.versionId, postVersions.versionId))
      .where(and(gt(postVersions.versionId, lastId), isNull(passages.passageId)))
      .orderBy(asc(postVersions.versionId))
      .limit(BATCH);
    if (rows.length === 0) break;

    const values = rows.flatMap((row) =>
      passageRecords(row.message, usesSectionLabels(APPROVED_SCOPE, row)).map((record) => ({ versionId: row.versionId, ...record })),
    );
    for (let start = 0; start < values.length; start += 2_000) {
      await db.insert(passages).values(values.slice(start, start + 2_000)).onConflictDoNothing();
    }
    versions += rows.length;
    created += values.length;
    lastId = rows.at(-1)!.versionId;
  }
  return { versions, passages: created };
}

/** Rebuilds every visible thread's search entries from saved data. */
async function rebuildSearch(db: Db) {
  const rows = await db.select({ threadId: threads.threadId, nodeId: threads.nodeId }).from(threads).where(isNull(threads.hiddenAt));
  for (const row of rows) {
    await db.transaction((tx) => indexThread(tx, row.threadId, APPROVED_SCOPE.forums.get(row.nodeId) === "court"));
  }
  return { threads: rows.length };
}

/**
 * Jobs a release needs once, run in order by the worker when it starts. To
 * rebuild search after changing how posts are read, add a new task with a new
 * name; never rename or remove one that has shipped.
 */
export const DEPLOY_TASKS: DeployTask[] = [
  { name: "2026-12-01 backfill passages", run: backfillPassages },
  { name: "2026-12-05 organizations from Case names", run: async (db) => ({ created: (await createOrganizations(db)).length }) },
  { name: "2026-12-21 rebuild search", run: rebuildSearch },
  {
    name: "2026-12-26 label Oakridge Building Regulations",
    run: async (db) => {
      await db.transaction((tx) => relabelThread(tx, OAKRIDGE_BUILDING_REGULATIONS));
      return {};
    },
  },
  { name: "2026-12-29 charge and claim fields in templates", run: async (db) => ({ templates: await addClaimFields(db) }) },
  { name: "2026-12-29 sentence fields in templates", run: async (db) => ({ templates: await addClaimFields(db) }) },
];

/**
 * Runs each task not yet done, and records it. A failed task stops the rest
 * until the worker next starts, so later tasks never run on top of it.
 * Returns the name of the task that failed, if any.
 */
export async function runDeployTasks(db: Db, tasks = DEPLOY_TASKS): Promise<string | null> {
  const failed = await withSyncLock(db, async () => {
    await loadAddedDocuments(db);
    const done = new Set((await db.select({ name: deployTasks.name }).from(deployTasks)).map((row) => row.name));
    for (const task of tasks) {
      if (done.has(task.name)) continue;
      log("deploy_task_started", { task: task.name });
      try {
        const result = await task.run(db);
        await db.insert(deployTasks).values({ name: task.name, finishedAt: new Date() });
        log("deploy_task_finished", { task: task.name, ...result });
      } catch (error) {
        log("deploy_task_failed", { task: task.name, ...describeError(error) });
        return task.name;
      }
    }
    return null;
  });
  return failed ?? null;
}

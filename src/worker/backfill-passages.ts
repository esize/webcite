import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { passageRecords } from "@/bbcode/records";
import { createDb } from "@/db/client";
import { passages, posts, postVersions, threads } from "@/db/schema";
import { APPROVED_SCOPE, usesSectionLabels } from "@/sync/scope";
import { describeError, log } from "./log";

const BATCH = 500;

/**
 * Adds passages to versions saved before passages existed. With --relabel,
 * also updates section labels on saved passages whose text still matches.
 */
async function main() {
  if (process.argv.includes("--relabel")) return relabel();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 2 });

  let lastId = 0;
  let versions = 0;
  let created = 0;
  try {
    for (;;) {
      const rows = await db
        .select({
          versionId: postVersions.versionId,
          message: postVersions.message,
          threadId: threads.threadId,
          nodeId: threads.nodeId,
        })
        .from(postVersions)
        .innerJoin(posts, eq(posts.postId, postVersions.postId))
        .innerJoin(threads, eq(threads.threadId, posts.threadId))
        .leftJoin(passages, eq(passages.versionId, postVersions.versionId))
        .where(and(gt(postVersions.versionId, lastId), isNull(passages.passageId)))
        .orderBy(asc(postVersions.versionId))
        .limit(BATCH);
      if (rows.length === 0) break;

      const values = rows.flatMap((row) =>
        passageRecords(row.message, usesSectionLabels(APPROVED_SCOPE, row)).map(
          (record) => ({ versionId: row.versionId, ...record }),
        ),
      );
      for (let start = 0; start < values.length; start += 2_000) {
        await db
          .insert(passages)
          .values(values.slice(start, start + 2_000))
          .onConflictDoNothing();
      }

      versions += rows.length;
      created += values.length;
      lastId = rows.at(-1)!.versionId;
    }
    log("passages_backfilled", { versions, passages: created });
  } finally {
    await db.$client.end();
  }
}

async function relabel() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 2 });
  let changed = 0;
  let lastId = 0;
  try {
    for (;;) {
      const rows = await db
        .select({
          versionId: postVersions.versionId,
          message: postVersions.message,
          threadId: threads.threadId,
          nodeId: threads.nodeId,
        })
        .from(postVersions)
        .innerJoin(posts, eq(posts.postId, postVersions.postId))
        .innerJoin(threads, eq(threads.threadId, posts.threadId))
        .where(gt(postVersions.versionId, lastId))
        .orderBy(asc(postVersions.versionId))
        .limit(BATCH);
      if (rows.length === 0) break;

      for (const row of rows) {
        const records = passageRecords(row.message, usesSectionLabels(APPROVED_SCOPE, row));
        const saved = await db
          .select({ passageId: passages.passageId, ordinal: passages.ordinal, label: passages.label, textHash: passages.textHash })
          .from(passages)
          .where(eq(passages.versionId, row.versionId));
        const byOrdinal = new Map(records.map((record) => [record.ordinal, record]));
        for (const passage of saved) {
          const record = byOrdinal.get(passage.ordinal);
          if (!record || record.textHash !== passage.textHash || record.label === passage.label) continue;
          await db.update(passages).set({ label: record.label }).where(eq(passages.passageId, passage.passageId));
          changed += 1;
        }
      }
      lastId = rows.at(-1)!.versionId;
    }
    log("passages_relabelled", { changed });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  log("backfill_failed", describeError(error));
  process.exitCode = 1;
});

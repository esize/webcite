import { readFile, writeFile } from "node:fs/promises";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "@/db/client";
import { corrections, threads } from "@/db/schema";
import { APPROVED_SCOPE } from "@/sync/scope";
import { indexThread } from "@/sync/search-index";
import { describeError, log } from "./log";

const USAGE = "Usage: pnpm corrections export <file> | import <file>";

const exportedRow = z.object({
  threadId: z.number().int().positive(),
  postId: z.number().int().positive().nullable(),
  field: z.enum(["title", "status", "officers", "decision", "post_role"]),
  value: z.unknown(),
  createdByDiscordId: z.string(),
  createdByName: z.string(),
  createdAt: z.coerce.date(),
  revertedAt: z.coerce.date().nullable(),
  revertedByDiscordId: z.string().nullable(),
});
const exportFile = z.object({ version: z.literal(1), corrections: z.array(exportedRow) });

/**
 * Exports or restores admin Corrections. Exports can contain details about
 * removed items, so keep them out of Git and delete them on the Q12 schedule.
 * Restoring never brings back a removed thread: rows for missing threads are skipped.
 */
async function main() {
  const [command, file] = process.argv.slice(2);
  if (!["export", "import"].includes(command) || !file) throw new Error(USAGE);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 2 });

  try {
    if (command === "export") {
      const rows = await db.select().from(corrections).orderBy(asc(corrections.correctionId));
      const data = rows.map(({ correctionId, ...row }) => {
        void correctionId;
        return row;
      });
      await writeFile(file, JSON.stringify({ version: 1, corrections: data }, null, 2), { mode: 0o600, flag: "wx" });
      log("corrections_exported", { count: data.length });
      return;
    }

    const parsed = exportFile.parse(JSON.parse(await readFile(file, "utf8")));
    const threadIds = [...new Set(parsed.corrections.map((row) => row.threadId))];
    const existing = threadIds.length
      ? await db.select({ threadId: threads.threadId, nodeId: threads.nodeId }).from(threads).where(inArray(threads.threadId, threadIds))
      : [];
    const known = new Map(existing.map((thread) => [thread.threadId, thread.nodeId]));
    const rows = parsed.corrections.filter((row) => known.has(row.threadId));

    await db.transaction(async (tx) => {
      for (const threadId of known.keys()) await tx.delete(corrections).where(eq(corrections.threadId, threadId));
      if (rows.length) await tx.insert(corrections).values(rows);
      for (const [threadId, nodeId] of known) {
        await indexThread(tx, threadId, APPROVED_SCOPE.forums.get(nodeId) === "court");
      }
    });
    log("corrections_imported", { count: rows.length, skipped: parsed.corrections.length - rows.length });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && error.message === USAGE) console.error(USAGE);
  else log("corrections_failed", describeError(error));
  process.exitCode = 1;
});

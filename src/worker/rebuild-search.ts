import { isNull } from "drizzle-orm";
import { createDb } from "@/db/client";
import { threads } from "@/db/schema";
import { APPROVED_SCOPE } from "@/sync/scope";
import { embedPending } from "@/search/vectors";
import { createVoyageEmbedder } from "@/search/voyage";
import { indexThread } from "@/sync/search-index";
import { describeError, log } from "./log";

/** Rebuilds every visible thread's search entries from saved data. */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 2 });
  try {
    const rows = await db.select({ threadId: threads.threadId, nodeId: threads.nodeId }).from(threads).where(isNull(threads.hiddenAt));
    for (const row of rows) {
      await db.transaction((tx) => indexThread(tx, row.threadId, APPROVED_SCOPE.forums.get(row.nodeId) === "court"));
    }
    // Sections whose text is unchanged keep their embeddings; only new ones are sent to Voyage AI.
    const key = process.env.VOYAGE_API_KEY;
    const embedded = key ? await embedPending(db, createVoyageEmbedder(key), Number.POSITIVE_INFINITY) : 0;
    log("search_rebuilt", { threads: rows.length, sections_embedded: embedded, meaning_search: Boolean(key) });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  log("rebuild_failed", describeError(error));
  process.exitCode = 1;
});

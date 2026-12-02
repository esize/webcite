import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import { searchVectors } from "@/db/schema";
import type { Chunk } from "./chunks";
import { EMBEDDING_MODEL, type EmbedTexts } from "./voyage";

type Executor = Pick<Db, "delete" | "insert" | "select" | "update">;

/**
 * Makes a thread's stored sections match `chunks`. A section whose text is
 * unchanged keeps its embedding; new or changed ones wait to be embedded.
 * An empty list removes the thread's sections, such as when it's hidden.
 */
export async function saveChunks(db: Executor, threadId: number, chunks: Chunk[]) {
  const existing = await db
    .select({ vectorId: searchVectors.vectorId, bodyHash: searchVectors.bodyHash })
    .from(searchVectors)
    .where(eq(searchVectors.threadId, threadId));
  const unused = new Map<string, number[]>();
  for (const row of existing) unused.set(row.bodyHash, [...(unused.get(row.bodyHash) ?? []), row.vectorId]);

  const fresh: (typeof searchVectors.$inferInsert)[] = [];
  for (const chunk of chunks) {
    const vectorId = unused.get(chunk.bodyHash)?.shift();
    if (vectorId === undefined) {
      fresh.push({ threadId, ...chunk, model: EMBEDDING_MODEL, embedding: null });
      continue;
    }
    // Same text: keep the embedding, and follow the passage if it moved.
    await db
      .update(searchVectors)
      .set({ postId: chunk.postId, passageId: chunk.passageId, section: chunk.section })
      .where(eq(searchVectors.vectorId, vectorId));
  }

  const stale = [...unused.values()].flat();
  if (stale.length) await db.delete(searchVectors).where(inArray(searchVectors.vectorId, stale));
  for (let start = 0; start < fresh.length; start += 500) {
    await db.insert(searchVectors).values(fresh.slice(start, start + 500));
  }
}

/**
 * Embeds sections that have no embedding yet, or one from another model,
 * up to `limit`. Returns how many were embedded.
 */
export async function embedPending(db: Db, embed: EmbedTexts, limit: number, shouldStop: () => boolean = () => false) {
  let done = 0;
  while (done < limit && !shouldStop()) {
    const batch = await db
      .select({ vectorId: searchVectors.vectorId, body: searchVectors.body })
      .from(searchVectors)
      .where(or(isNull(searchVectors.embedding), ne(searchVectors.model, EMBEDDING_MODEL)))
      .orderBy(searchVectors.vectorId)
      .limit(Math.min(128, limit - done));
    if (batch.length === 0) break;
    const embeddings = await embed(
      batch.map((row) => row.body),
      "document",
    );
    for (const [index, row] of batch.entries()) {
      await db
        .update(searchVectors)
        .set({ embedding: embeddings[index], model: EMBEDDING_MODEL })
        .where(and(eq(searchVectors.vectorId, row.vectorId)));
    }
    done += batch.length;
  }
  return done;
}

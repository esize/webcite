import { asc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { addedDocuments, threads } from "@/db/schema";
import { ItemUnavailableError } from "@/xenforo/errors";
import type { XenForoClient } from "@/xenforo/client";
import { type AddedDocument, setAddedDocuments } from "./added";

/** Reads every Added Document and makes it the list this process uses. */
export async function loadAddedDocuments(db: Db): Promise<AddedDocument[]> {
  const rows = await db
    .select({
      threadId: addedDocuments.threadId,
      nodeId: addedDocuments.nodeId,
      town: addedDocuments.town,
      forum: addedDocuments.forum,
      label: addedDocuments.label,
    })
    .from(addedDocuments);
  setAddedDocuments(rows);
  return rows;
}

/** Added Documents for the admin page, with the thread once the worker has read it. */
export async function listAddedDocuments(db: Db) {
  return db
    .select({
      threadId: addedDocuments.threadId,
      nodeId: addedDocuments.nodeId,
      unavailableAt: addedDocuments.unavailableAt,
      town: addedDocuments.town,
      forum: addedDocuments.forum,
      label: addedDocuments.label,
      addedByName: addedDocuments.addedByName,
      createdAt: addedDocuments.createdAt,
      title: threads.title,
      hiddenAt: threads.hiddenAt,
    })
    .from(addedDocuments)
    .leftJoin(threads, eq(threads.threadId, addedDocuments.threadId))
    .orderBy(asc(addedDocuments.createdAt));
}

export type AddedDocumentRow = Awaited<ReturnType<typeof listAddedDocuments>>[number];

/** Keeps each new Added Document to the forum it is in now, so a later move out of it stops the sync. */
export async function pinAddedDocuments(db: Db, client: XenForoClient, now = new Date()) {
  const unpinned = await db.select({ threadId: addedDocuments.threadId }).from(addedDocuments).where(isNull(addedDocuments.nodeId));
  for (const { threadId } of unpinned) {
    const thread = await readThread(client, threadId);
    await db
      .update(addedDocuments)
      .set(thread ? { nodeId: thread.nodeId, unavailableAt: null } : { unavailableAt: now })
      .where(eq(addedDocuments.threadId, threadId));
  }
}

/** The thread, or null when the forum doesn't show it and the key still works. */
async function readThread(client: XenForoClient, threadId: number) {
  try {
    return await client.getThread(threadId);
  } catch (error) {
    if (!(error instanceof ItemUnavailableError)) throw error;
    await client.verifyKey();
    return null;
  }
}

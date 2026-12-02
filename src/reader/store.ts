import type { JSONContent } from "@tiptap/core";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { toBbCode } from "@/drafting/bbcode";
import { exportDrafts } from "@/drafting/store";
import { bookmarks, readerSettings, savedCitations, threads } from "@/db/schema";

export const NOTE_MAX = 5_000;

export const citationSet = z.object({
  bbcode: z.string().max(2_000),
  plain: z.string().max(2_000),
  markdown: z.string().max(2_000),
});

export const newSavedCitation = z.object({
  threadId: z.number().int().positive(),
  citation: citationSet,
  /** Reopens the passage and version that was cited. */
  href: z.string().regex(/^\/(?!\/)/).max(300),
});

export type CitationSet = z.infer<typeof citationSet>;
export type NewSavedCitation = z.infer<typeof newSavedCitation>;

export type SavedBookmark = { threadId: number; title: string; note: string; savedAt: Date };
export type SavedCitationItem = SavedBookmark & { id: number; citation: CitationSet; href: string };

const visible = (threadId: number) => and(eq(threads.threadId, threadId), isNull(threads.hiddenAt));

async function isVisible(db: Db, threadId: number) {
  const [thread] = await db.select({ threadId: threads.threadId }).from(threads).where(visible(threadId));
  return Boolean(thread);
}

export async function listBookmarks(db: Db, userId: string): Promise<SavedBookmark[]> {
  return db
    .select({ threadId: bookmarks.threadId, title: threads.title, note: bookmarks.note, savedAt: bookmarks.savedAt })
    .from(bookmarks)
    .innerJoin(threads, eq(threads.threadId, bookmarks.threadId))
    .where(and(eq(bookmarks.userId, userId), isNull(threads.hiddenAt)))
    .orderBy(desc(bookmarks.savedAt));
}

export async function listSavedCitations(db: Db, userId: string): Promise<SavedCitationItem[]> {
  const rows = await db
    .select({
      id: savedCitations.savedCitationId,
      threadId: savedCitations.threadId,
      title: threads.title,
      citation: savedCitations.citation,
      href: savedCitations.href,
      note: savedCitations.note,
      savedAt: savedCitations.savedAt,
    })
    .from(savedCitations)
    .innerJoin(threads, eq(threads.threadId, savedCitations.threadId))
    .where(and(eq(savedCitations.userId, userId), isNull(threads.hiddenAt)))
    .orderBy(desc(savedCitations.savedAt), desc(savedCitations.savedCitationId));
  return rows.map((row) => ({ ...row, citation: citationSet.parse(row.citation) }));
}

export async function isBookmarked(db: Db, userId: string, threadId: number) {
  const [row] = await db
    .select({ threadId: bookmarks.threadId })
    .from(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.threadId, threadId)));
  return Boolean(row);
}

/** Returns whether the thread is bookmarked afterwards. */
export async function toggleBookmark(db: Db, userId: string, threadId: number): Promise<boolean> {
  const removed = await db
    .delete(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.threadId, threadId)))
    .returning();
  if (removed.length > 0) return false;
  if (!(await isVisible(db, threadId))) return false;
  await db.insert(bookmarks).values({ userId, threadId, savedAt: new Date() }).onConflictDoNothing();
  return true;
}

export async function saveCitation(db: Db, userId: string, item: NewSavedCitation): Promise<boolean> {
  if (!(await isVisible(db, item.threadId))) return false;
  await db.insert(savedCitations).values({ userId, ...item, savedAt: new Date() });
  return true;
}

export async function setBookmarkNote(db: Db, userId: string, threadId: number, note: string) {
  await db
    .update(bookmarks)
    .set({ note: note.slice(0, NOTE_MAX) })
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.threadId, threadId)));
}

export async function setCitationNote(db: Db, userId: string, id: number, note: string) {
  await db
    .update(savedCitations)
    .set({ note: note.slice(0, NOTE_MAX) })
    .where(and(eq(savedCitations.userId, userId), eq(savedCitations.savedCitationId, id)));
}

export async function removeBookmark(db: Db, userId: string, threadId: number) {
  await db.delete(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.threadId, threadId)));
}

export async function removeCitation(db: Db, userId: string, id: number) {
  await db
    .delete(savedCitations)
    .where(and(eq(savedCitations.userId, userId), eq(savedCitations.savedCitationId, id)));
}

export async function getFilingName(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ filingName: readerSettings.filingName })
    .from(readerSettings)
    .where(eq(readerSettings.userId, userId));
  return row?.filingName ?? null;
}

export async function setFilingName(db: Db, userId: string, name: string) {
  const filingName = name.trim().slice(0, 100) || null;
  const values = { filingName, updatedAt: new Date() };
  await db
    .insert(readerSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: readerSettings.userId, set: values });
}

/** Everything Webcite keeps for one Reader, for download. */
export async function exportReaderData(db: Db, userId: string) {
  const [filingName, savedBookmarks, citations, drafts] = await Promise.all([
    getFilingName(db, userId),
    listBookmarks(db, userId),
    listSavedCitations(db, userId),
    exportDrafts(db, userId),
  ]);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    filingName,
    bookmarks: savedBookmarks,
    citations,
    drafts: drafts.map((draft) => ({ ...draft, bbcode: toBbCode(draft.content as JSONContent) })),
  };
}

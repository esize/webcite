import type { JSONContent } from "@tiptap/core";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { toBbCode } from "@/drafting/bbcode";
import { upgradeFields } from "@/drafting/fields";
import { exportDrafts } from "@/drafting/store";
import { exportUsage } from "@/usage/store";
import { bookmarks, favoriteTemplates, readerSettings, savedCitations, templates, threads } from "@/db/schema";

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

export type RemovedBookmark = { threadId: number; note: string; savedAt: Date };
export type RemovedCitation = NewSavedCitation & { note: string; savedAt: Date };

/** Deletes a bookmark and returns it, so it can be put back. */
export async function removeBookmark(db: Db, userId: string, threadId: number): Promise<RemovedBookmark | null> {
  const [row] = await db
    .delete(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.threadId, threadId)))
    .returning({ threadId: bookmarks.threadId, note: bookmarks.note, savedAt: bookmarks.savedAt });
  return row ?? null;
}

/** Deletes a saved citation and returns it, so it can be put back. */
export async function removeCitation(db: Db, userId: string, id: number): Promise<RemovedCitation | null> {
  const [row] = await db
    .delete(savedCitations)
    .where(and(eq(savedCitations.userId, userId), eq(savedCitations.savedCitationId, id)))
    .returning({
      threadId: savedCitations.threadId,
      citation: savedCitations.citation,
      href: savedCitations.href,
      note: savedCitations.note,
      savedAt: savedCitations.savedAt,
    });
  return row ? { ...row, citation: row.citation as CitationSet } : null;
}

/** Puts back a removed bookmark, in its old place in the list. */
export async function restoreBookmark(db: Db, userId: string, item: RemovedBookmark) {
  if (!(await isVisible(db, item.threadId))) return;
  await db
    .insert(bookmarks)
    .values({ userId, threadId: item.threadId, note: item.note.slice(0, NOTE_MAX), savedAt: item.savedAt })
    .onConflictDoNothing();
}

/** Puts back a removed saved citation, in its old place in the list. */
export async function restoreCitation(db: Db, userId: string, item: RemovedCitation) {
  if (!(await isVisible(db, item.threadId))) return;
  await db.insert(savedCitations).values({ userId, ...item, note: item.note.slice(0, NOTE_MAX) });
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

/** The Reader's favorite templates still offered, in the order they were chosen. */
export async function listFavoriteTemplates(db: Db, userId: string): Promise<{ templateId: number; name: string; savedAt: Date }[]> {
  return db
    .select({ templateId: favoriteTemplates.templateId, name: templates.name, savedAt: favoriteTemplates.savedAt })
    .from(favoriteTemplates)
    .innerJoin(templates, eq(templates.templateId, favoriteTemplates.templateId))
    .where(and(eq(favoriteTemplates.userId, userId), eq(templates.isActive, true)))
    .orderBy(asc(favoriteTemplates.savedAt), asc(favoriteTemplates.templateId));
}

/** Marks or unmarks a template as a favorite. Only active templates can be marked. Returns whether it is one afterwards. */
export async function setFavoriteTemplate(db: Db, userId: string, templateId: number, favorite: boolean): Promise<boolean> {
  if (!favorite) {
    await db.delete(favoriteTemplates).where(and(eq(favoriteTemplates.userId, userId), eq(favoriteTemplates.templateId, templateId)));
    return false;
  }
  const [active] = await db
    .select({ templateId: templates.templateId })
    .from(templates)
    .where(and(eq(templates.templateId, templateId), eq(templates.isActive, true)));
  if (!active) return false;
  await db.insert(favoriteTemplates).values({ userId, templateId, savedAt: new Date() }).onConflictDoNothing();
  return true;
}

/** Everything WebCite keeps for one Reader, for download. */
export async function exportReaderData(db: Db, userId: string) {
  const [filingName, savedBookmarks, citations, favorites, drafts, usage] = await Promise.all([
    getFilingName(db, userId),
    listBookmarks(db, userId),
    listSavedCitations(db, userId),
    listFavoriteTemplates(db, userId),
    exportDrafts(db, userId),
    exportUsage(db, userId),
  ]);
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    filingName,
    bookmarks: savedBookmarks,
    citations,
    favoriteTemplates: favorites.map(({ name, savedAt }) => ({ name, savedAt })),
    drafts: drafts.map((draft) => ({ ...draft, bbcode: toBbCode(upgradeFields(draft.content as JSONContent)) })),
    usage,
  };
}

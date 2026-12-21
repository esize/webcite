"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { recordUsage } from "@/usage/store";
import * as store from "./store";

const id = z.number().int().positive();
const note = z.string().max(store.NOTE_MAX);

export async function toggleBookmark(threadId: number): Promise<boolean> {
  const viewer = await requireReader();
  const db = getDb();
  const bookmarked = await store.toggleBookmark(db, viewer.userId, id.parse(threadId));
  if (bookmarked) await recordUsage(db, viewer.userId, "bookmark_added");
  revalidatePath("/saved");
  return bookmarked;
}

export async function saveCitation(item: store.NewSavedCitation): Promise<boolean> {
  const viewer = await requireReader();
  const parsed = store.newSavedCitation.safeParse(item);
  if (!parsed.success) return false;
  const db = getDb();
  const saved = await store.saveCitation(db, viewer.userId, parsed.data);
  if (saved) await recordUsage(db, viewer.userId, "citation_saved");
  revalidatePath("/saved");
  return saved;
}

/** Counts a citation copied to the clipboard, in BBCode, plain text or Markdown. */
export async function recordCitationCopy(format: "bbcode" | "plain" | "markdown") {
  const viewer = await requireReader();
  await recordUsage(getDb(), viewer.userId, "citation_copied", z.enum(["bbcode", "plain", "markdown"]).parse(format));
}

export async function setNote(kind: "bookmark" | "citation", key: number, value: string) {
  const viewer = await requireReader();
  const setter = kind === "bookmark" ? store.setBookmarkNote : store.setCitationNote;
  await setter(getDb(), viewer.userId, id.parse(key), note.parse(value));
  revalidatePath("/saved");
}

export type Removed =
  | { kind: "bookmark"; item: store.RemovedBookmark }
  | { kind: "citation"; item: store.RemovedCitation };

/** Removes a bookmark or saved citation, and returns it for "Undo". */
export async function removeSaved(kind: "bookmark" | "citation", key: number): Promise<Removed | null> {
  const viewer = await requireReader();
  const db = getDb();
  const removed =
    kind === "bookmark"
      ? await store.removeBookmark(db, viewer.userId, id.parse(key)).then((item) => item && ({ kind, item }) as const)
      : await store.removeCitation(db, viewer.userId, id.parse(key)).then((item) => item && ({ kind, item }) as const);
  return removed;
}

const removedItem = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("bookmark"), item: z.object({ threadId: id, note, savedAt: z.date() }) }),
  z.object({ kind: z.literal("citation"), item: store.newSavedCitation.extend({ note, savedAt: z.date() }) }),
]);

/** Puts back what removeSaved removed. */
export async function restoreSaved(removed: Removed) {
  const viewer = await requireReader();
  const parsed = removedItem.parse(removed);
  if (parsed.kind === "bookmark") await store.restoreBookmark(getDb(), viewer.userId, parsed.item);
  else await store.restoreCitation(getDb(), viewer.userId, parsed.item);
  revalidatePath("/saved");
}

export async function setFilingName(name: string) {
  const viewer = await requireReader();
  await store.setFilingName(getDb(), viewer.userId, z.string().max(100).parse(name));
  revalidatePath("/settings");
}

/** Marks or unmarks a template as one of the Reader's favorites. Returns whether it is one afterwards. */
export async function setFavoriteTemplate(templateId: number, favorite: boolean): Promise<boolean> {
  const viewer = await requireReader();
  return store.setFavoriteTemplate(getDb(), viewer.userId, id.parse(templateId), z.boolean().parse(favorite));
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import * as store from "./store";

const id = z.number().int().positive();
const note = z.string().max(store.NOTE_MAX);

export async function toggleBookmark(threadId: number): Promise<boolean> {
  const viewer = await requireReader();
  const bookmarked = await store.toggleBookmark(getDb(), viewer.userId, id.parse(threadId));
  revalidatePath("/saved");
  return bookmarked;
}

export async function saveCitation(item: store.NewSavedCitation): Promise<boolean> {
  const viewer = await requireReader();
  const parsed = store.newSavedCitation.safeParse(item);
  if (!parsed.success) return false;
  const saved = await store.saveCitation(getDb(), viewer.userId, parsed.data);
  revalidatePath("/saved");
  return saved;
}

export async function setNote(kind: "bookmark" | "citation", key: number, value: string) {
  const viewer = await requireReader();
  const setter = kind === "bookmark" ? store.setBookmarkNote : store.setCitationNote;
  await setter(getDb(), viewer.userId, id.parse(key), note.parse(value));
  revalidatePath("/saved");
}

export async function removeSaved(kind: "bookmark" | "citation", key: number) {
  const viewer = await requireReader();
  const remove = kind === "bookmark" ? store.removeBookmark : store.removeCitation;
  await remove(getDb(), viewer.userId, id.parse(key));
  revalidatePath("/saved");
}

export async function setFilingName(name: string) {
  const viewer = await requireReader();
  await store.setFilingName(getDb(), viewer.userId, z.string().max(100).parse(name));
  revalidatePath("/settings");
  revalidatePath("/drafts/new");
}

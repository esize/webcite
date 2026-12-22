"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { loadAddedDocuments } from "@/content/added-documents";
import { getDb } from "@/db/client";
import { addedDocuments } from "@/db/schema";
import { APPROVED_SCOPE } from "@/sync/scope";
import { relabelThread } from "@/sync/store";
import type { ActionResult } from "./actions";
import { parseListing, parseThreadId } from "./added-listings";

const input = z.object({ link: z.string(), listing: z.string(), label: z.string().trim().max(80) });

/** Adds a thread WebCite doesn't read, or changes where an added one is listed. */
export async function saveAddedDocument(values: z.input<typeof input>): Promise<ActionResult> {
  const viewer = await requireEditor();
  const parsed = input.safeParse(values);
  if (!parsed.success) return { error: "Those details aren't valid." };

  const threadId = parseThreadId(parsed.data.link);
  if (!threadId) return { error: "Paste a link to a forum thread, such as https://www.democracycraft.net/threads/example.123/." };
  if (APPROVED_SCOPE.threads.has(threadId)) return { error: "WebCite already reads that thread." };

  const listing = parseListing(parsed.data.listing);
  if (!listing) return { error: "Choose where to list it." };
  const label = parsed.data.label || null;
  if (listing.town && !label) return { error: "Give a Town document a label, such as Act of Council." };
  if (listing.forum !== null && label) return { error: "Only Town documents and court guides take a label." };

  const db = getDb();
  const listed = { ...listing, label };
  await db
    .insert(addedDocuments)
    .values({ threadId, ...listed, addedByDiscordId: viewer.discordId, addedByName: viewer.name, createdAt: new Date() })
    .onConflictDoUpdate({ target: addedDocuments.threadId, set: listed });
  await loadAddedDocuments(db);
  // A new listing can change whether its sections are numbered, so saved text is relabelled now rather than at the next edit.
  await db.transaction((tx) => relabelThread(tx, threadId));
  return { ok: true };
}

/** Stops WebCite reading an Added Document. The next full sync hides what it saved. */
export async function removeAddedDocument(threadId: number): Promise<ActionResult> {
  await requireEditor();
  if (!z.number().int().positive().safeParse(threadId).success) return { error: "That document isn't valid." };
  const db = getDb();
  await db.delete(addedDocuments).where(eq(addedDocuments.threadId, threadId));
  await loadAddedDocuments(db);
  return { ok: true };
}

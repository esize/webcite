import { getSchema, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { drafts } from "@/db/schema";
import { draftExtensions } from "./extensions";
import { copyImages } from "./images";

export const TITLE_MAX = 200;
const CONTENT_MAX = 500_000;

export const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export type DraftSummary = { id: number; title: string; updatedAt: Date; filedAt: Date | null };
export type Draft = DraftSummary & { content: JSONContent; revision: number; kind: string | null; caseThreadId: number | null };

let schema: Schema | undefined;

/** Whether the content is a document the editor can open, and small enough to store. */
export function isValidContent(content: unknown): content is JSONContent {
  if (JSON.stringify(content ?? null).length > CONTENT_MAX) return false;
  schema ??= getSchema(draftExtensions());
  try {
    schema.nodeFromJSON(content).check();
    return true;
  } catch {
    return false;
  }
}

const cleanTitle = (title: string) => title.trim().slice(0, TITLE_MAX) || "Untitled draft";
const owned = (userId: string, id: number) => and(eq(drafts.userId, userId), eq(drafts.draftId, id));

const columns = {
  id: drafts.draftId,
  title: drafts.title,
  updatedAt: drafts.updatedAt,
  filedAt: drafts.filedAt,
};

export async function listDrafts(db: Db, userId: string): Promise<DraftSummary[]> {
  return db.select(columns).from(drafts).where(eq(drafts.userId, userId)).orderBy(desc(drafts.updatedAt));
}

export async function getDraft(db: Db, userId: string, id: number): Promise<Draft | null> {
  const [row] = await db
    .select({ ...columns, content: drafts.content, revision: drafts.revision, kind: drafts.kind, caseThreadId: drafts.caseThreadId })
    .from(drafts)
    .where(owned(userId, id));
  return row ? { ...row, content: row.content as JSONContent } : null;
}

type DraftOrigin = { kind?: string | null; templateId?: number | null; caseThreadId?: number | null };

export async function createDraft(
  db: Db,
  userId: string,
  title: string,
  content: JSONContent = EMPTY_DOC,
  origin: DraftOrigin = {},
) {
  if (!isValidContent(content)) throw new Error("Draft content is not valid");
  const now = new Date();
  const [row] = await db
    .insert(drafts)
    .values({ userId, title: cleanTitle(title), content, ...origin, createdAt: now, updatedAt: now })
    .returning({ id: drafts.draftId });
  return row.id;
}

export type SaveResult = { status: "saved"; revision: number } | { status: "conflict" | "missing" | "invalid" };

/** Saves only if nobody saved since `revision`, such as another open tab. */
export async function saveDraft(
  db: Db,
  userId: string,
  id: number,
  revision: number,
  change: { title: string; content: unknown },
): Promise<SaveResult> {
  if (!isValidContent(change.content)) return { status: "invalid" };
  const [row] = await db
    .update(drafts)
    .set({ title: cleanTitle(change.title), content: change.content, revision: revision + 1, updatedAt: new Date() })
    .where(and(owned(userId, id), eq(drafts.revision, revision)))
    .returning({ revision: drafts.revision });
  if (row) return { status: "saved", revision: row.revision };
  return (await getDraft(db, userId, id)) ? { status: "conflict" } : { status: "missing" };
}

export async function duplicateDraft(db: Db, userId: string, id: number): Promise<number | null> {
  const draft = await getDraft(db, userId, id);
  if (!draft) return null;
  const copyId = await createDraft(db, userId, `Copy of ${draft.title}`, draft.content, { kind: draft.kind });
  // The copy gets its own images, so deleting either Draft leaves the other whole.
  const content = await copyImages(db, userId, copyId, draft.content);
  if (content !== draft.content) await db.update(drafts).set({ content }).where(owned(userId, copyId));
  return copyId;
}

export async function setFiled(db: Db, userId: string, id: number, isFiled: boolean) {
  await db
    .update(drafts)
    .set({ filedAt: isFiled ? new Date() : null })
    .where(owned(userId, id));
}

export async function deleteDraft(db: Db, userId: string, id: number) {
  await db.delete(drafts).where(owned(userId, id));
}

export async function exportDrafts(db: Db, userId: string) {
  return db
    .select({ ...columns, content: drafts.content, createdAt: drafts.createdAt })
    .from(drafts)
    .where(eq(drafts.userId, userId))
    .orderBy(desc(drafts.updatedAt));
}

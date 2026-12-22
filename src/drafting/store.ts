import type { JSONContent } from "@tiptap/core";
import { randomBytes } from "node:crypto";
import { type Column, and, desc, eq, exists, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { authAccounts, authUsers, draftEditors, drafts, memberAccess } from "@/db/schema";
import { DELETE_AFTER_MS } from "@/sync/store";
import { draftSchema } from "./extensions";
import { upgradeFields } from "./fields";
import { copyImages } from "./images";
import { encodeDraft, TITLE_MAX } from "./ydoc";

const CONTENT_MAX = 500_000;

export const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export type DraftSummary = { id: number; title: string; updatedAt: Date; filedAt: Date | null };
export type DraftRole = "owner" | "editor";
export type Draft = DraftSummary & {
  content: JSONContent;
  kind: string | null;
  caseThreadId: number | null;
  shareToken: string | null;
  editToken: string | null;
  role: DraftRole;
  owner: { id: string; name: string };
  /** When the Draft is deleted, because its owner lost access to WebCite; null while they have it. */
  deletedOn: Date | null;
};

/** Whether the content is a document the editor can open, and small enough to store. */
export function isValidContent(content: unknown): content is JSONContent {
  if (JSON.stringify(content ?? null).length > CONTENT_MAX) return false;
  try {
    draftSchema().nodeFromJSON(content).check();
    return true;
  } catch {
    return false;
  }
}

export const cleanTitle = (title: string) => title.trim().slice(0, TITLE_MAX) || "Untitled draft";
export const owned = (userId: string, id: number) => and(eq(drafts.userId, userId), eq(drafts.draftId, id));

/** Whether the Reader joined the Draft as an editor. */
export const editing = (userId: string) =>
  exists(
    sql`(select 1 from ${draftEditors} where ${draftEditors.draftId} = ${drafts.draftId} and ${draftEditors.userId} = ${userId})`,
  );

/** The Draft, if the Reader owns it or edits it. */
export const openable = (userId: string, id: number | Column) => and(eq(drafts.draftId, id), or(eq(drafts.userId, userId), editing(userId)));

/** Tells the collab server that who may edit a Draft changed, so it closes connections that lost access. */
export async function notifyAccessChanged(db: Db, id: number) {
  await db.execute(sql`select pg_notify('draft_access', ${String(id)})`);
}

/** Whether the Reader owns the Draft, edits it, or neither. */
export async function draftRole(db: Db, userId: string, id: number): Promise<DraftRole | null> {
  const [row] = await db.select({ ownerId: drafts.userId }).from(drafts).where(openable(userId, id));
  if (!row) return null;
  return row.ownerId === userId ? "owner" : "editor";
}

const columns = {
  id: drafts.draftId,
  title: drafts.title,
  updatedAt: drafts.updatedAt,
  filedAt: drafts.filedAt,
};

export async function listDrafts(db: Db, userId: string): Promise<DraftSummary[]> {
  return db.select(columns).from(drafts).where(eq(drafts.userId, userId)).orderBy(desc(drafts.updatedAt));
}

/** A Draft the Reader owns or edits. Only its owner gets its links. */
export async function getDraft(db: Db, userId: string, id: number): Promise<Draft | null> {
  const [row] = await db
    .select({
      ...columns,
      content: drafts.content,
      kind: drafts.kind,
      caseThreadId: drafts.caseThreadId,
      shareToken: drafts.shareToken,
      editToken: drafts.editToken,
      ownerId: drafts.userId,
      ownerName: authUsers.name,
      ownerIsReader: memberAccess.isReader,
      ownerCheckedAt: memberAccess.checkedAt,
    })
    .from(drafts)
    .innerJoin(authUsers, eq(authUsers.id, drafts.userId))
    .leftJoin(authAccounts, and(eq(authAccounts.userId, drafts.userId), eq(authAccounts.providerId, "discord")))
    .leftJoin(memberAccess, eq(memberAccess.discordId, authAccounts.accountId))
    .where(openable(userId, id));
  if (!row) return null;
  const { ownerId, ownerName, ownerIsReader, ownerCheckedAt, shareToken, editToken, ...draft } = row;
  const role: DraftRole = ownerId === userId ? "owner" : "editor";
  return {
    ...draft,
    content: upgradeFields(row.content as JSONContent),
    shareToken: role === "owner" ? shareToken : null,
    editToken: role === "owner" ? editToken : null,
    role,
    owner: { id: ownerId, name: ownerName },
    deletedOn: ownerIsReader === false && ownerCheckedAt ? new Date(ownerCheckedAt.getTime() + DELETE_AFTER_MS) : null,
  };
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
  const clean = cleanTitle(title);
  const [row] = await db
    .insert(drafts)
    .values({ userId, title: clean, content, ydoc: Buffer.from(encodeDraft(clean, content)), ...origin, createdAt: now, updatedAt: now })
    .returning({ id: drafts.draftId });
  return row.id;
}

/** The shared document the collab server opens, or null when the Draft is gone. */
export async function getDraftDoc(db: Db, id: number): Promise<{ userId: string; ydoc: Buffer } | null> {
  const [row] = await db.select({ userId: drafts.userId, ydoc: drafts.ydoc }).from(drafts).where(eq(drafts.draftId, id));
  return row ?? null;
}

/**
 * Keeps the collab server's shared document, with the title and JSON read from it.
 * Content the editor couldn't open isn't kept, so the last good version stays.
 */
export async function storeDraftDoc(db: Db, id: number, ydoc: Uint8Array, change: { title: string; content: unknown }): Promise<boolean> {
  if (!isValidContent(change.content)) return false;
  await db
    .update(drafts)
    .set({ title: cleanTitle(change.title), content: change.content, ydoc: Buffer.from(ydoc), updatedAt: new Date() })
    .where(eq(drafts.draftId, id));
  return true;
}

type CopySource = { userId: string; draftId?: number; title: string; content: JSONContent; kind: string | null };

/** Makes a new Draft for the Reader from another, with its own copies of the images, so deleting either leaves the other whole. */
async function copyDraft(db: Db, userId: string, source: CopySource): Promise<number> {
  const title = `Copy of ${source.title}`;
  const copyId = await createDraft(db, userId, title, source.content, { kind: source.kind });
  const content = await copyImages(db, source, { userId, draftId: copyId }, source.content);
  if (content !== source.content) {
    await db
      .update(drafts)
      .set({ content, ydoc: Buffer.from(encodeDraft(cleanTitle(title), content)) })
      .where(owned(userId, copyId));
  }
  return copyId;
}

/** Copies a Draft the Reader owns or edits into their own Drafts. */
export async function duplicateDraft(db: Db, userId: string, id: number): Promise<number | null> {
  const draft = await getDraft(db, userId, id);
  return draft ? copyDraft(db, userId, { ...draft, userId: draft.owner.id, draftId: draft.id }) : null;
}

export async function setFiled(db: Db, userId: string, id: number, isFiled: boolean) {
  await db
    .update(drafts)
    .set({ filedAt: isFiled ? new Date() : null })
    .where(owned(userId, id));
}

/** Starts or stops sharing a Draft by link. Sharing again gives a new link, so an old one stays dead. */
export async function setShared(db: Db, userId: string, id: number, isShared: boolean): Promise<string | null> {
  const shareToken = isShared ? randomBytes(24).toString("base64url") : null;
  const [row] = await db.update(drafts).set({ shareToken }).where(owned(userId, id)).returning({ shareToken: drafts.shareToken });
  return row?.shareToken ?? null;
}

export type SharedDraft = { id: number; userId: string; title: string; content: JSONContent; kind: string | null; updatedAt: Date };

/** A Draft shared by link, while its Reader still has access. */
export async function getSharedDraft(db: Db, token: string): Promise<SharedDraft | null> {
  // Tokens are 24 random bytes in base64url.
  if (!/^[\w-]{32}$/.test(token)) return null;
  const [row] = await db
    .select({
      id: drafts.draftId,
      userId: drafts.userId,
      title: drafts.title,
      content: drafts.content,
      kind: drafts.kind,
      updatedAt: drafts.updatedAt,
    })
    .from(drafts)
    .innerJoin(authAccounts, and(eq(authAccounts.userId, drafts.userId), eq(authAccounts.providerId, "discord")))
    .innerJoin(memberAccess, eq(memberAccess.discordId, authAccounts.accountId))
    .where(and(eq(drafts.shareToken, token), eq(memberAccess.isReader, true)));
  return row ? { ...row, content: upgradeFields(row.content as JSONContent) } : null;
}

/** Copies a Draft shared by link into the Reader's own Drafts, with only the images the shared page shows. */
export async function copySharedDraft(db: Db, userId: string, token: string): Promise<number | null> {
  const shared = await getSharedDraft(db, token);
  return shared ? copyDraft(db, userId, { ...shared, draftId: shared.id }) : null;
}

export async function deleteDraft(db: Db, userId: string, id: number) {
  const deleted = await db.delete(drafts).where(owned(userId, id)).returning({ id: drafts.draftId });
  if (deleted.length > 0) await notifyAccessChanged(db, id);
}

export async function exportDrafts(db: Db, userId: string) {
  return db
    .select({ ...columns, content: drafts.content, createdAt: drafts.createdAt })
    .from(drafts)
    .where(eq(drafts.userId, userId))
    .orderBy(desc(drafts.updatedAt));
}

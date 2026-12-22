import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { authAccounts, authUsers, draftEditors, draftImages, drafts, memberAccess } from "@/db/schema";
import { editing, notifyAccessChanged, owned } from "./store";

export const EDITORS_MAX = 20;

export type Person = { id: string; name: string; image: string | null };

/** Starts or stops letting Readers join a Draft by its edit link. A new link stops joins by the old one, but not those who joined. */
export async function setEditable(db: Db, userId: string, id: number, isEditable: boolean): Promise<string | null> {
  const editToken = isEditable ? randomBytes(24).toString("base64url") : null;
  const [row] = await db.update(drafts).set({ editToken }).where(owned(userId, id)).returning({ editToken: drafts.editToken });
  return row?.editToken ?? null;
}

export type Joinable = { id: number; title: string; owner: Person };

/** The Draft an edit link opens, while its owner still has access. */
export async function getJoinable(db: Db, token: string): Promise<Joinable | null> {
  // Tokens are 24 random bytes in base64url.
  if (!/^[\w-]{32}$/.test(token)) return null;
  const [row] = await db
    .select({ id: drafts.draftId, title: drafts.title, ownerId: authUsers.id, ownerName: authUsers.name, ownerImage: authUsers.image })
    .from(drafts)
    .innerJoin(authUsers, eq(authUsers.id, drafts.userId))
    .innerJoin(authAccounts, and(eq(authAccounts.userId, drafts.userId), eq(authAccounts.providerId, "discord")))
    .innerJoin(memberAccess, eq(memberAccess.discordId, authAccounts.accountId))
    .where(and(eq(drafts.editToken, token), eq(memberAccess.isReader, true)));
  if (!row) return null;
  return { id: row.id, title: row.title, owner: { id: row.ownerId, name: row.ownerName, image: row.ownerImage } };
}

export type JoinResult = { draftId: number } | { error: string };

/** Adds the Reader as an editor of the Draft an edit link opens. Joining again, or the owner joining, changes nothing. */
export async function joinDraft(db: Db, userId: string, token: string): Promise<JoinResult> {
  const joinable = await getJoinable(db, token);
  if (!joinable) return { error: "This edit link no longer works. Ask the owner for a new one." };
  const draftId = joinable.id;
  if (joinable.owner.id === userId) return { draftId };
  return db.transaction(async (tx) => {
    // Locks the Draft so two Readers joining at once cannot pass the limit.
    await tx.select({ id: drafts.draftId }).from(drafts).where(eq(drafts.draftId, draftId)).for("update");
    const [joined] = await tx
      .select({ userId: draftEditors.userId })
      .from(draftEditors)
      .where(and(eq(draftEditors.draftId, draftId), eq(draftEditors.userId, userId)));
    if (joined) return { draftId };
    const [{ total }] = await tx.select({ total: count() }).from(draftEditors).where(eq(draftEditors.draftId, draftId));
    if (total >= EDITORS_MAX) return { error: `A draft can have up to ${EDITORS_MAX} editors.` };
    await tx.insert(draftEditors).values({ draftId, userId, joinedAt: new Date() });
    return { draftId };
  });
}

/** Everyone who edits a Draft with its owner, in the order they joined. */
export async function listEditors(db: Db, id: number): Promise<Person[]> {
  return db
    .select({ id: authUsers.id, name: authUsers.name, image: authUsers.image })
    .from(draftEditors)
    .innerJoin(authUsers, eq(authUsers.id, draftEditors.userId))
    .where(eq(draftEditors.draftId, id))
    .orderBy(asc(draftEditors.joinedAt));
}

async function dropEditor(db: Db, id: number, editorId: string): Promise<boolean> {
  const removed = await db
    .delete(draftEditors)
    .where(and(eq(draftEditors.draftId, id), eq(draftEditors.userId, editorId)))
    .returning({ userId: draftEditors.userId });
  if (removed.length === 0) return false;
  await notifyAccessChanged(db, id);
  return true;
}

/** Removes an editor from the owner's Draft. They lose it at once, even with it open. */
export async function removeEditor(db: Db, userId: string, id: number, editorId: string): Promise<boolean> {
  const [draft] = await db.select({ id: drafts.draftId }).from(drafts).where(owned(userId, id));
  return draft ? dropEditor(db, id, editorId) : false;
}

export async function leaveDraft(db: Db, userId: string, id: number): Promise<boolean> {
  return dropEditor(db, id, userId);
}

/** Hands the owner's Draft, with its images, to one of its editors. The old owner stays on as an editor. */
export async function transferOwnership(db: Db, userId: string, id: number, editorId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [draft] = await tx.select({ id: drafts.draftId }).from(drafts).where(owned(userId, id)).for("update");
    if (!draft) return false;
    const removed = await tx
      .delete(draftEditors)
      .where(and(eq(draftEditors.draftId, id), eq(draftEditors.userId, editorId)))
      .returning({ userId: draftEditors.userId });
    if (removed.length === 0) return false;
    await tx.insert(draftEditors).values({ draftId: id, userId, joinedAt: new Date() });
    await tx.update(drafts).set({ userId: editorId }).where(eq(drafts.draftId, id));
    await tx.update(draftImages).set({ userId: editorId }).where(eq(draftImages.draftId, id));
    return true;
  });
}

export type SharedWithMe = { id: number; title: string; updatedAt: Date; owner: string };

/** The Drafts the Reader edits with someone else, most recently changed first. */
export async function listSharedDrafts(db: Db, userId: string): Promise<SharedWithMe[]> {
  return db
    .select({ id: drafts.draftId, title: drafts.title, updatedAt: drafts.updatedAt, owner: authUsers.name })
    .from(drafts)
    .innerJoin(authUsers, eq(authUsers.id, drafts.userId))
    .where(editing(userId))
    .orderBy(desc(drafts.updatedAt));
}

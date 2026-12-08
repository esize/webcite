import { getSchema, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { authAccounts, drafts, memberAccess } from "@/db/schema";
import { draftExtensions } from "./extensions";
import { upgradeFields } from "./fields";
import { copyImages } from "./images";

export const TITLE_MAX = 200;
const CONTENT_MAX = 500_000;

export const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export type DraftSummary = { id: number; title: string; updatedAt: Date; filedAt: Date | null };
export type Draft = DraftSummary & {
  content: JSONContent;
  revision: number;
  kind: string | null;
  caseThreadId: number | null;
  shareToken: string | null;
};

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
    .select({
      ...columns,
      content: drafts.content,
      revision: drafts.revision,
      kind: drafts.kind,
      caseThreadId: drafts.caseThreadId,
      shareToken: drafts.shareToken,
    })
    .from(drafts)
    .where(owned(userId, id));
  return row ? { ...row, content: upgradeFields(row.content as JSONContent) } : null;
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

type CopySource = { userId: string; draftId?: number; title: string; content: JSONContent; kind: string | null };

/** Makes a new Draft for the Reader from another, with its own copies of the images, so deleting either leaves the other whole. */
async function copyDraft(db: Db, userId: string, source: CopySource): Promise<number> {
  const copyId = await createDraft(db, userId, `Copy of ${source.title}`, source.content, { kind: source.kind });
  const content = await copyImages(db, source, { userId, draftId: copyId }, source.content);
  if (content !== source.content) await db.update(drafts).set({ content }).where(owned(userId, copyId));
  return copyId;
}

export async function duplicateDraft(db: Db, userId: string, id: number): Promise<number | null> {
  const draft = await getDraft(db, userId, id);
  return draft ? copyDraft(db, userId, { ...draft, userId }) : null;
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
  await db.delete(drafts).where(owned(userId, id));
}

export async function exportDrafts(db: Db, userId: string) {
  return db
    .select({ ...columns, content: drafts.content, createdAt: drafts.createdAt })
    .from(drafts)
    .where(eq(drafts.userId, userId))
    .orderBy(desc(drafts.updatedAt));
}

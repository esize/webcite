import type { JSONContent } from "@tiptap/core";
import { and, count, eq, inArray } from "drizzle-orm";
import { sniffType } from "@/content/attachments";
import type { Db } from "@/db/client";
import { draftImages, drafts } from "@/db/schema";
import { openable } from "./store";

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGES_PER_DRAFT = 100;

export type ImageUpload = { imageId: number } | { error: string };

/** Stores an image pasted into a Draft the Reader owns or edits, as the owner's. Only PNG, JPEG, GIF and WebP are kept. */
export async function saveImage(db: Db, userId: string, draftId: number, data: Uint8Array): Promise<ImageUpload> {
  if (data.byteLength > IMAGE_MAX_BYTES) return { error: "Images can be up to 5 MB." };
  const sniffed = sniffType(data);
  if (!sniffed.isImage) return { error: "Only PNG, JPEG, GIF and WebP images can be pasted." };
  const [draft] = await db
    .select({ ownerId: drafts.userId })
    .from(drafts)
    .where(openable(userId, draftId));
  if (!draft) return { error: "That draft no longer exists." };
  const [{ total }] = await db.select({ total: count() }).from(draftImages).where(eq(draftImages.draftId, draftId));
  if (total >= IMAGES_PER_DRAFT) return { error: `A draft can hold up to ${IMAGES_PER_DRAFT} images.` };
  const [row] = await db
    .insert(draftImages)
    .values({ userId: draft.ownerId, draftId, contentType: sniffed.type, data: Buffer.from(data), byteSize: data.byteLength, createdAt: new Date() })
    .returning({ imageId: draftImages.imageId });
  return { imageId: row.imageId };
}

/** An image in a Draft the Reader owns or edits. Nobody else, admins included, can read it. */
export async function readImage(db: Db, userId: string, imageId: number) {
  const [row] = await db
    .select({ contentType: draftImages.contentType, data: draftImages.data })
    .from(draftImages)
    .innerJoin(drafts, openable(userId, draftImages.draftId))
    .where(eq(draftImages.imageId, imageId));
  return row ?? null;
}

/** An image in a Draft shared by link, for anyone with the link. */
export async function readSharedImage(db: Db, draftId: number, imageId: number) {
  const [row] = await db
    .select({ contentType: draftImages.contentType, data: draftImages.data })
    .from(draftImages)
    .where(and(eq(draftImages.draftId, draftId), eq(draftImages.imageId, imageId)));
  return row ?? null;
}

export function imageIdsIn(node: JSONContent): number[] {
  const own = node.type === "draftImage" && typeof node.attrs?.imageId === "number" ? [node.attrs.imageId] : [];
  return [...own, ...(node.content ?? []).flatMap(imageIdsIn)];
}

function mapImages(node: JSONContent, ids: Map<number, number>): JSONContent {
  if (node.type === "draftImage") {
    const id = ids.get(node.attrs?.imageId);
    return { ...node, attrs: { ...node.attrs, imageId: id ?? null } };
  }
  return node.content ? { ...node, content: node.content.map((child) => mapImages(child, ids)) } : node;
}

type ImageSource = { userId: string; draftId?: number };
type ImageTarget = { userId: string; draftId: number };

/**
 * Copies the images a Draft's content shows to another Draft, and points the
 * content at the copies. A source Draft limits it to that Draft's own images.
 */
export async function copyImages(db: Db, from: ImageSource, to: ImageTarget, content: JSONContent): Promise<JSONContent> {
  const ids = [...new Set(imageIdsIn(content))];
  if (ids.length === 0) return content;
  const rows = await db
    .select()
    .from(draftImages)
    .where(
      and(
        eq(draftImages.userId, from.userId),
        from.draftId === undefined ? undefined : eq(draftImages.draftId, from.draftId),
        inArray(draftImages.imageId, ids),
      ),
    );
  const copies = new Map<number, number>();
  for (const row of rows) {
    const [copy] = await db
      .insert(draftImages)
      .values({ ...to, contentType: row.contentType, data: row.data, byteSize: row.byteSize, createdAt: new Date() })
      .returning({ imageId: draftImages.imageId });
    copies.set(row.imageId, copy.imageId);
  }
  return mapImages(content, copies);
}

import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { attachments, posts, threads } from "@/db/schema";
import type { FileStore } from "@/sync/files";

type Sniffed = { type: string; extension: string; isImage: boolean };

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
  bytes.every((byte, index) => data[offset + index] === byte);
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/** Identifies a file by its contents, never by its name. */
export function sniffType(data: Uint8Array): Sniffed {
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { type: "image/png", extension: "png", isImage: true };
  }
  if (startsWith(data, [0xff, 0xd8, 0xff])) {
    return { type: "image/jpeg", extension: "jpg", isImage: true };
  }
  if (startsWith(data, ascii("GIF87a")) || startsWith(data, ascii("GIF89a"))) {
    return { type: "image/gif", extension: "gif", isImage: true };
  }
  if (startsWith(data, ascii("RIFF")) && startsWith(data, ascii("WEBP"), 8)) {
    return { type: "image/webp", extension: "webp", isImage: true };
  }
  if (startsWith(data, ascii("%PDF-"))) {
    return { type: "application/pdf", extension: "pdf", isImage: false };
  }
  return { type: "application/octet-stream", extension: "bin", isImage: false };
}

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "private, no-store", "Content-Type": "text/plain" },
  });

/** Serves a stored attachment only while it and its post are visible. */
export async function serveAttachment(db: Db, files: FileStore, attachmentId: number) {
  const [row] = await db
    .select({ attachmentId: attachments.attachmentId })
    .from(attachments)
    .innerJoin(posts, eq(posts.postId, attachments.postId))
    .innerJoin(threads, eq(threads.threadId, posts.threadId))
    .where(
      and(
        eq(attachments.attachmentId, attachmentId),
        eq(attachments.fileStatus, "stored"),
        isNull(attachments.hiddenAt),
        isNull(posts.hiddenAt),
        isNull(threads.hiddenAt),
      ),
    );
  if (!row) return notFound();

  const data = await files.read(attachmentId);
  if (!data) return notFound();

  const sniffed = sniffType(data);
  const disposition = sniffed.isImage ? "inline" : "attachment";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": sniffed.type,
      "Content-Disposition": `${disposition}; filename="attachment-${attachmentId}.${sniffed.extension}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

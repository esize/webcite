import { connection } from "next/server";
import { getDb } from "@/db/client";
import { serveAttachment } from "@/content/attachments";
import { createFileStore } from "@/sync/files";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/attachments/[attachmentId]">,
) {
  await connection();
  const attachmentId = Number((await params).attachmentId);
  if (!Number.isSafeInteger(attachmentId) || attachmentId <= 0) {
    return new Response("Not found", { status: 404 });
  }

  const files = createFileStore(process.env.ATTACHMENTS_DIR ?? ".local-data/attachments");
  return serveAttachment(getDb(), files, attachmentId);
}

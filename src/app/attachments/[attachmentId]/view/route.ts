import { connection } from "next/server";
import { getViewer } from "@/auth/access";
import { viewForumPdf } from "@/content/attachments";
import { getDb } from "@/db/client";

/** A PDF attachment from the forum, shown in the browser instead of downloaded. */
export async function GET(_request: Request, { params }: RouteContext<"/attachments/[attachmentId]/view">) {
  await connection();
  if ((await getViewer()).status !== "reader") return new Response("Not found", { status: 404 });
  const attachmentId = Number((await params).attachmentId);
  if (!Number.isSafeInteger(attachmentId) || attachmentId <= 0) return new Response("Not found", { status: 404 });
  return viewForumPdf(getDb(), attachmentId);
}

import { connection } from "next/server";
import { getViewer } from "@/auth/access";
import { getDb } from "@/db/client";
import { IMAGE_MAX_BYTES, saveImage } from "@/drafting/images";

/** Stores an image pasted or dropped into the Draft. The body is the image itself. */
export async function POST(request: Request, { params }: RouteContext<"/drafts/[draftId]/images">) {
  await connection();
  const viewer = await getViewer();
  if (viewer.status !== "reader") return new Response("Not found", { status: 404 });
  const draftId = Number((await params).draftId);
  if (!Number.isSafeInteger(draftId) || draftId <= 0) return new Response("Not found", { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > IMAGE_MAX_BYTES) {
    return Response.json({ error: "Images can be up to 5 MB." }, { status: 413 });
  }
  const data = new Uint8Array(await request.arrayBuffer());
  const result = await saveImage(getDb(), viewer.userId, draftId, data);
  return Response.json(result, { status: "error" in result ? 400 : 201 });
}

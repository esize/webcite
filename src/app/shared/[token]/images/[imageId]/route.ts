import { connection } from "next/server";
import { getDb } from "@/db/client";
import { readSharedImage } from "@/drafting/images";
import { getSharedDraft } from "@/drafting/store";

const notFound = () => new Response("Not found", { status: 404 });

/** An image in a Draft shared by link. */
export async function GET(_request: Request, { params }: RouteContext<"/shared/[token]/images/[imageId]">) {
  await connection();
  const { token, imageId: rawId } = await params;
  const imageId = Number(rawId);
  if (!Number.isSafeInteger(imageId) || imageId <= 0) return notFound();
  const db = getDb();
  const draft = await getSharedDraft(db, token);
  const image = draft && (await readSharedImage(db, draft.id, imageId));
  if (!image) return notFound();
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.contentType,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // Not cached, so an image stops loading as soon as sharing stops.
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

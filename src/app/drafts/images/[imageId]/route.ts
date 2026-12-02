import { connection } from "next/server";
import { getViewer } from "@/auth/access";
import { getDb } from "@/db/client";
import { readImage } from "@/drafting/images";

const notFound = () => new Response("Not found", { status: 404 });

/** One of the Reader's own Draft images. */
export async function GET(_request: Request, { params }: RouteContext<"/drafts/images/[imageId]">) {
  await connection();
  const viewer = await getViewer();
  if (viewer.status !== "reader") return notFound();
  const imageId = Number((await params).imageId);
  if (!Number.isSafeInteger(imageId) || imageId <= 0) return notFound();
  const image = await readImage(getDb(), viewer.userId, imageId);
  if (!image) return notFound();
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.contentType,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

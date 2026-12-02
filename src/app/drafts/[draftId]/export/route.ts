import { connection } from "next/server";
import { getViewer } from "@/auth/access";
import { getDb } from "@/db/client";
import { toBbCode } from "@/drafting/bbcode";
import { getDraft } from "@/drafting/store";

export async function GET(_request: Request, { params }: RouteContext<"/drafts/[draftId]/export">) {
  await connection();
  const viewer = await getViewer();
  if (viewer.status !== "reader") return new Response("Not found", { status: 404 });
  const draftId = Number((await params).draftId);
  const draft = Number.isSafeInteger(draftId) && draftId > 0 ? await getDraft(getDb(), viewer.userId, draftId) : null;
  if (!draft) return new Response("Not found", { status: 404 });
  const filename = draft.title.replace(/[^\w -]+/g, "").trim().slice(0, 80) || "draft";
  return new Response(toBbCode(draft.content), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.txt"`,
      "Cache-Control": "no-store",
    },
  });
}

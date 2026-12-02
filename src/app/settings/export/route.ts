import { connection } from "next/server";
import { getViewer } from "@/auth/access";
import { getDb } from "@/db/client";
import { exportReaderData } from "@/reader/store";

export async function GET() {
  await connection();
  const viewer = await getViewer();
  if (viewer.status !== "reader") return new Response("Not found", { status: 404 });
  const data = await exportReaderData(getDb(), viewer.userId);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="webcite-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

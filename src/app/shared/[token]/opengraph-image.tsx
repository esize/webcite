import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { getSharedDraft } from "@/drafting/store";
import { OG_SIZE, ogCard } from "@/lib/og-card";

export const alt = "A shared draft";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

/** Not cached, so a Draft's title stops showing once sharing is turned off (ADR 0007). */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const draft = await getSharedDraft(getDb(), (await params).token);
  return ogCard({
    title: draft?.title ?? "Shared draft",
    subtitle: draft ? `Shared draft · last edited ${formatTime(draft.updatedAt)}` : "This link no longer works.",
    headers: { "cache-control": "no-store" },
  });
}

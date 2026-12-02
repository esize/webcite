import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { getDraft } from "@/drafting/store";
import { DraftEditor } from "./draft-editor";

export const metadata: Metadata = { title: "Draft · Webcite" };

export default async function DraftPage({ params }: PageProps<"/drafts/[draftId]">) {
  const viewer = await requireReader();
  const draftId = Number((await params).draftId);
  if (!Number.isSafeInteger(draftId) || draftId <= 0) notFound();
  const draft = await getDraft(getDb(), viewer.userId, draftId);
  if (!draft) notFound();
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <DraftEditor
        key={draft.revision}
        draftId={draft.id}
        initialTitle={draft.title}
        initialContent={draft.content}
        initialRevision={draft.revision}
        kind={draft.kind}
      />
    </main>
  );
}

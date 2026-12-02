import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { loadThread } from "@/content/documents";
import { linkedUrls, repealedCitations } from "@/drafting/checks";
import { highestExhibits } from "@/drafting/exhibits";
import { getDraft } from "@/drafting/store";
import { getFilingName } from "@/reader/store";
import { DraftEditor } from "./draft-editor";

export const metadata: Metadata = { title: "Draft · Webcite" };

export default async function DraftPage({ params }: PageProps<"/drafts/[draftId]">) {
  const viewer = await requireReader();
  const draftId = Number((await params).draftId);
  if (!Number.isSafeInteger(draftId) || draftId <= 0) notFound();
  const draft = await getDraft(getDb(), viewer.userId, draftId);
  if (!draft) notFound();
  const caseThread = draft.caseThreadId ? await loadThread(draft.caseThreadId) : null;
  const filedExhibits = caseThread?.status === "ok" ? highestExhibits(caseThread.posts.map((post) => post.message)) : {};
  const [repealed, filerName] = await Promise.all([
    repealedCitations(getDb(), linkedUrls(draft.content)),
    getFilingName(getDb(), viewer.userId),
  ]);
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <DraftEditor
        key={draft.revision}
        draftId={draft.id}
        initialTitle={draft.title}
        initialContent={draft.content}
        initialRevision={draft.revision}
        kind={draft.kind}
        filedExhibits={filedExhibits}
        initialRepealed={repealed}
        filerName={filerName ?? ""}
      />
    </main>
  );
}

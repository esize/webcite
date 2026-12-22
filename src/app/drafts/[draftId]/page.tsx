import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireReader } from "@/auth/access";
import { Page } from "@/components/page";
import { getDb } from "@/db/client";
import { loadThread } from "@/content/documents";
import { linkedUrls, repealedCitations } from "@/drafting/checks";
import { highestExhibits } from "@/drafting/exhibits";
import { colorOf, safeImage } from "@/drafting/presence";
import { getDraft } from "@/drafting/store";
import { getFilingName } from "@/reader/store";
import { DraftEditor } from "./draft-editor";

export const metadata: Metadata = { title: "Draft" };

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
    <Page>
      <DraftEditor
        draftId={draft.id}
        role={draft.role}
        owner={draft.owner}
        self={{ id: viewer.userId, name: viewer.name, image: safeImage(viewer.image), color: colorOf(viewer.userId) }}
        deletedOn={draft.deletedOn}
        editToken={draft.editToken}
        initialTitle={draft.title}
        initialContent={draft.content}
        kind={draft.kind}
        filedExhibits={filedExhibits}
        initialRepealed={repealed}
        filerName={filerName ?? ""}
        isFiled={draft.filedAt !== null}
        shareToken={draft.shareToken}
      />
    </Page>
  );
}

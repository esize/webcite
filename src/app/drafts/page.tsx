import { FilePen, FilePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireReader } from "@/auth/access";
import { NewDraftButton } from "@/components/new-draft-menu";
import { Page, PageHeader } from "@/components/page";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Card } from "@/components/ui/card";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { type SharedWithMe, listSharedDrafts } from "@/drafting/editors";
import { type DraftSummary, listDrafts } from "@/drafting/store";
import { DraftActions } from "./draft-actions";

export const metadata: Metadata = { title: "Drafts" };

function DraftList({ drafts, empty }: { drafts: DraftSummary[]; empty: string }) {
  if (drafts.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {drafts.map((draft) => (
        <Card key={draft.id} size="sm" render={<li />} className="flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 text-base">
          <div className="min-w-0 flex-1">
            <Link href={`/drafts/${draft.id}`} className="font-medium underline-offset-4 hover:underline">
              {draft.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {draft.filedAt ? `Filed ${formatTime(draft.filedAt)}` : `Edited ${formatTime(draft.updatedAt)}`}
            </p>
          </div>
          <DraftActions draftId={draft.id} title={draft.title} isFiled={draft.filedAt !== null} />
        </Card>
      ))}
    </ul>
  );
}

function SharedList({ drafts }: { drafts: SharedWithMe[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {drafts.map((draft) => (
        <Card key={draft.id} size="sm" render={<li />} className="px-4 text-base">
          <div className="min-w-0">
            <Link href={`/drafts/${draft.id}`} className="font-medium underline-offset-4 hover:underline">
              {draft.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {draft.owner}&apos;s draft · Edited {formatTime(draft.updatedAt)}
            </p>
          </div>
        </Card>
      ))}
    </ul>
  );
}

export default async function DraftsPage() {
  const viewer = await requireReader();
  const [drafts, shared] = await Promise.all([listDrafts(getDb(), viewer.userId), listSharedDrafts(getDb(), viewer.userId)]);
  const inProgress = drafts.filter((draft) => !draft.filedAt);
  const filed = drafts.filter((draft) => draft.filedAt);
  return (
    <Page>
      <PageHeader
        title="Drafts"
        description="Write a filing or bill here, then copy it as BBCode into a new forum post. Only you can see your drafts, unless you share one by link or invite editors."
        actions={
          drafts.length > 0 && (
            <NewDraftButton>
              <FilePlus data-icon="inline-start" />
              New draft
            </NewDraftButton>
          )
        }
      />
      {drafts.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FilePen />
            </EmptyMedia>
            <EmptyTitle>No drafts yet</EmptyTitle>
            <EmptyDescription>Start from a template for a filing, bill or resolution, or from a blank page.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <NewDraftButton>
              <FilePlus data-icon="inline-start" />
              New draft
            </NewDraftButton>
          </EmptyContent>
        </Empty>
      ) : (
        <>
      <section aria-labelledby="in-progress" className="flex flex-col gap-3">
        <h2 id="in-progress" className="text-lg font-semibold">In progress ({inProgress.length})</h2>
        <DraftList drafts={inProgress} empty="Nothing in progress." />
      </section>
      <section aria-labelledby="filed" className="flex flex-col gap-3">
        <h2 id="filed" className="text-lg font-semibold">Filed ({filed.length})</h2>
        <DraftList drafts={filed} empty="Mark a draft as filed once you've posted it on the forum." />
      </section>
        </>
      )}
      {shared.length > 0 && (
        <section aria-labelledby="shared-with-me" className="flex flex-col gap-3">
          <h2 id="shared-with-me" className="text-lg font-semibold">Shared with me ({shared.length})</h2>
          <SharedList drafts={shared} />
        </section>
      )}
    </Page>
  );
}

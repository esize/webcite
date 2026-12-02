import { FilePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireReader } from "@/auth/access";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { createDraft } from "@/drafting/actions";
import { type DraftSummary, listDrafts } from "@/drafting/store";
import { DraftActions } from "./draft-actions";

export const metadata: Metadata = { title: "Drafts · Webcite" };

function DraftList({ drafts, empty }: { drafts: DraftSummary[]; empty: string }) {
  if (drafts.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {drafts.map((draft) => (
        <li key={draft.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-3 shadow-sm">
          <div className="min-w-0 flex-1">
            <Link href={`/drafts/${draft.id}`} className="font-medium underline-offset-4 hover:underline">
              {draft.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              {draft.filedAt ? `Filed ${formatTime(draft.filedAt)}` : `Edited ${formatTime(draft.updatedAt)}`}
            </p>
          </div>
          <DraftActions draftId={draft.id} isFiled={draft.filedAt !== null} />
        </li>
      ))}
    </ul>
  );
}

export default async function DraftsPage() {
  const viewer = await requireReader();
  const drafts = await listDrafts(getDb(), viewer.userId);
  const inProgress = drafts.filter((draft) => !draft.filedAt);
  const filed = drafts.filter((draft) => draft.filedAt);
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-serif text-3xl font-semibold">Drafts</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Write a filing or bill here, then copy it as BBCode into a new forum post. Only you can see your Drafts.
          </p>
        </div>
        <form action={createDraft}>
          <Button type="submit">
            <FilePlus data-icon="inline-start" />
            New draft
          </Button>
        </form>
      </div>
      <section aria-labelledby="in-progress" className="flex flex-col gap-3">
        <h2 id="in-progress" className="text-lg font-semibold">In progress ({inProgress.length})</h2>
        <DraftList drafts={inProgress} empty="No drafts yet." />
      </section>
      <section aria-labelledby="filed" className="flex flex-col gap-3">
        <h2 id="filed" className="text-lg font-semibold">Filed ({filed.length})</h2>
        <DraftList drafts={filed} empty="Mark a draft as filed once you've posted it on the forum." />
      </section>
    </main>
  );
}

"use client";

import { Archive, ArchiveRestore, CopyPlus, Download, Trash2 } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { deleteDraft, duplicateDraft, setFiled } from "@/drafting/actions";

export function DraftActions({ draftId, isFiled }: { draftId: number; isFiled: boolean }) {
  const [isPending, startTransition] = useTransition();
  const run = (action: () => Promise<void>) => startTransition(action);
  return (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run(() => duplicateDraft(draftId))}>
        <CopyPlus data-icon="inline-start" />
        Duplicate
      </Button>
      <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run(() => setFiled(draftId, !isFiled))}>
        {isFiled ? <ArchiveRestore data-icon="inline-start" /> : <Archive data-icon="inline-start" />}
        {isFiled ? "Not filed" : "Mark as filed"}
      </Button>
      <Button size="sm" variant="ghost" nativeButton={false} render={<a href={`/drafts/${draftId}/export`} />}>
        <Download data-icon="inline-start" />
        BBCode
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={isPending}
        onClick={() => {
          if (window.confirm("Delete this draft? This can't be undone.")) run(() => deleteDraft(draftId));
        }}
      >
        <Trash2 data-icon="inline-start" />
        Delete
      </Button>
    </div>
  );
}

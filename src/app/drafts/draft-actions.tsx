"use client";

import { Archive, ArchiveRestore, CopyPlus, Download, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteDraft, duplicateDraft, setFiled } from "@/drafting/actions";

export function DraftActions({ draftId, title, isFiled }: { draftId: number; title: string; isFiled: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [isConfirming, setIsConfirming] = useState(false);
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
      <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setIsConfirming(true)}>
        <Trash2 data-icon="inline-start" />
        Delete
      </Button>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{title}&rdquo; and its images will be deleted. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isPending}
              onClick={() => {
                setIsConfirming(false);
                run(() => deleteDraft(draftId));
              }}
            >
              Delete draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

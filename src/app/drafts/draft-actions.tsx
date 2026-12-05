"use client";

import { Archive, ArchiveRestore, CopyPlus, Download, Ellipsis, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import posthog from "posthog-js";
import { Hint } from "@/components/hint";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteDraft, duplicateDraft, setFiled } from "@/drafting/actions";

type Props = { draftId: number; title: string; isFiled: boolean };

function useDraftActions({ draftId, isFiled }: Props, afterDelete?: () => void) {
  const [isPending, startTransition] = useTransition();
  const [isConfirming, setIsConfirming] = useState(false);
  return {
    isPending,
    isConfirming,
    setIsConfirming,
    duplicate: () =>
      startTransition(async () => {
        await duplicateDraft(draftId);
        posthog.capture("draft_duplicated");
      }),
    toggleFiled: () =>
      startTransition(async () => {
        await setFiled(draftId, !isFiled);
        posthog.capture("draft_filing_status_changed", { is_filed: !isFiled });
      }),
    remove: () =>
      startTransition(async () => {
        await deleteDraft(draftId);
        posthog.capture("draft_deleted");
        afterDelete?.();
      }),
  };
}

function ConfirmDelete({ title, actions }: { title: string; actions: ReturnType<typeof useDraftActions> }) {
  return (
    <AlertDialog open={actions.isConfirming} onOpenChange={actions.setIsConfirming}>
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
            disabled={actions.isPending}
            onClick={() => {
              actions.setIsConfirming(false);
              actions.remove();
            }}
          >
            Delete draft
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A draft's actions as buttons, for its row in the list. */
export function DraftActions(props: Props) {
  const actions = useDraftActions(props);
  const { draftId, isFiled } = props;
  return (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="ghost" disabled={actions.isPending} onClick={actions.duplicate}>
        <CopyPlus data-icon="inline-start" />
        Duplicate
      </Button>
      <Button size="sm" variant="ghost" disabled={actions.isPending} onClick={actions.toggleFiled}>
        {isFiled ? <ArchiveRestore data-icon="inline-start" /> : <Archive data-icon="inline-start" />}
        {isFiled ? "Not filed" : "Mark as filed"}
      </Button>
      <Button size="sm" variant="ghost" nativeButton={false} render={<a href={`/drafts/${draftId}/export`} />}>
        <Download data-icon="inline-start" />
        Download BBCode
      </Button>
      <Button size="sm" variant="ghost" disabled={actions.isPending} onClick={() => actions.setIsConfirming(true)}>
        <Trash2 data-icon="inline-start" />
        Delete
      </Button>
      <ConfirmDelete title={props.title} actions={actions} />
    </div>
  );
}

/** The same actions in a More menu, for the editor. */
export function DraftMenu(props: Props) {
  const router = useRouter();
  const actions = useDraftActions(props, () => router.push("/drafts"));
  const { draftId, isFiled } = props;
  return (
    <>
      <DropdownMenu>
        <Hint label="More">
          <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="More" disabled={actions.isPending} />}>
            <Ellipsis />
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={actions.duplicate}>
              <CopyPlus />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={actions.toggleFiled}>
              {isFiled ? <ArchiveRestore /> : <Archive />}
              {isFiled ? "Not filed" : "Mark as filed"}
            </DropdownMenuItem>
            <DropdownMenuItem render={<a href={`/drafts/${draftId}/export`} />}>
              <Download />
              Download BBCode
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => actions.setIsConfirming(true)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDelete title={props.title} actions={actions} />
    </>
  );
}

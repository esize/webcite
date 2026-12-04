"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { setDetails } from "@/admin/actions";
import { DocumentHeading } from "@/components/document/heading";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useEditMode } from "./edit-mode";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

/** The heading, which an admin edits in place: the title and the status shown beside the court. */
export function EditableHeading({
  threadId,
  kicker,
  title,
  forumTitle,
  status,
  forumStatus,
}: {
  threadId: number;
  kicker: string;
  title: string;
  forumTitle: string;
  /** The admin's status, or empty to show the forum's. */
  status: string;
  forumStatus: string | null;
}) {
  const { isEditing } = useEditMode();
  const [isOpen, setIsOpen] = useState(false);
  const shown = <DocumentHeading kicker={kicker} status={status || forumStatus} title={title} />;

  if (!isEditing) return shown;
  if (!isOpen) {
    return (
      <div className="group/heading relative">
        {shown}
        {title !== forumTitle && <p className="mt-1 text-xs text-muted-foreground">Forum title: {forumTitle}</p>}
        <Hint label="Edit title and status">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Edit title and status"
            className="absolute top-0 right-0"
            onClick={() => setIsOpen(true)}
          >
            <Pencil />
          </Button>
        </Hint>
      </div>
    );
  }
  return (
    <HeadingForm
      threadId={threadId}
      kicker={kicker}
      title={title}
      forumTitle={forumTitle}
      status={status}
      forumStatus={forumStatus}
      onDone={() => setIsOpen(false)}
    />
  );
}

function HeadingForm({
  threadId,
  kicker,
  title,
  forumTitle,
  status,
  forumStatus,
  onDone,
}: {
  threadId: number;
  kicker: string;
  title: string;
  forumTitle: string;
  status: string;
  forumStatus: string | null;
  onDone: () => void;
}) {
  const { run, isPending, error } = useAdminAction();
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftStatus, setDraftStatus] = useState(status);
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-dashed p-3"
      onKeyDown={(event) => event.key === "Escape" && onDone()}
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await setDetails(threadId, { title: draftTitle, status: draftStatus });
          if ("ok" in result) onDone();
          return result;
        });
      }}
    >
      <Field orientation="horizontal" className="items-center">
        <span className="shrink-0 text-sm text-muted-foreground">{kicker} ·</span>
        <FieldLabel htmlFor="heading-status" className="sr-only">
          Status
        </FieldLabel>
        <Input
          id="heading-status"
          value={draftStatus}
          maxLength={80}
          placeholder={forumStatus ? `${forumStatus} (the forum's)` : "Status"}
          onChange={(event) => setDraftStatus(event.target.value)}
          className="max-w-56"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="heading-title" className="sr-only">
          Title
        </FieldLabel>
        <Textarea
          id="heading-title"
          autoFocus
          rows={2}
          value={draftTitle}
          maxLength={300}
          onChange={(event) => setDraftTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          className="min-h-0 resize-none font-serif text-2xl leading-tight font-semibold md:text-3xl"
        />
        <FieldDescription className="flex flex-wrap items-center gap-x-2 text-xs">
          Forum title: {forumTitle}
          {draftTitle !== forumTitle && (
            <Button type="button" variant="link" size="xs" className="h-auto p-0" onClick={() => setDraftTitle(forumTitle)}>
              Use automatic
            </Button>
          )}
        </FieldDescription>
      </Field>
      {error && <FieldError>{error}</FieldError>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <SaveButton type="submit" isPending={isPending}>
          Save title
        </SaveButton>
      </div>
    </form>
  );
}

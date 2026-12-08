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

/** A document's Short Titles, which Cases don't have. */
export type ShortTitles = { current: string[]; detected: string[]; isCorrected: boolean };

type HeadingProps = {
  threadId: number;
  kicker: string;
  title: string;
  forumTitle: string;
  /** The admin's status, or empty to show the forum's. */
  status: string;
  forumStatus: string | null;
  alsoCitedAs: string[];
  shortTitles?: ShortTitles;
};

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((item, index) => item === b[index]);
const toLines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

/** The heading, which an admin edits in place: the title, its Short Titles and the status shown beside the court. */
export function EditableHeading(props: HeadingProps) {
  const { kicker, title, forumTitle, status, forumStatus, alsoCitedAs } = props;
  const { isEditing } = useEditMode();
  const [isOpen, setIsOpen] = useState(false);
  const shown = <DocumentHeading kicker={kicker} status={status || forumStatus} title={title} alsoCitedAs={alsoCitedAs} />;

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
  return <HeadingForm {...props} onDone={() => setIsOpen(false)} />;
}

/** What to save for Short Titles: nothing when unchanged, null to return to the detected ones. */
function shortTitlesToSave(lines: string[], shortTitles: ShortTitles | undefined) {
  if (!shortTitles || sameList(lines, shortTitles.current)) return undefined;
  return shortTitles.isCorrected && sameList(lines, shortTitles.detected) ? null : lines;
}

function HeadingForm({
  threadId,
  kicker,
  title,
  forumTitle,
  status,
  forumStatus,
  shortTitles,
  onDone,
}: HeadingProps & { onDone: () => void }) {
  const { run, isPending, error } = useAdminAction();
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftStatus, setDraftStatus] = useState(status);
  const [draftShortTitles, setDraftShortTitles] = useState(shortTitles?.current.join("\n") ?? "");
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-dashed p-3"
      onKeyDown={(event) => event.key === "Escape" && onDone()}
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await setDetails(threadId, {
            title: draftTitle,
            status: draftStatus,
            shortTitles: shortTitlesToSave(toLines(draftShortTitles), shortTitles),
          });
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
      {shortTitles && (
        <Field>
          <FieldLabel htmlFor="heading-short-titles">Short Titles</FieldLabel>
          <Textarea
            id="heading-short-titles"
            rows={2}
            value={draftShortTitles}
            onChange={(event) => setDraftShortTitles(event.target.value)}
            placeholder="One per line, such as RCEA"
          />
          <FieldDescription className="flex flex-wrap items-center gap-x-2 text-xs">
            {shortTitles.detected.length ? `Found in the text: ${shortTitles.detected.join(" · ")}` : "None found in the text."}
            {shortTitles.isCorrected && !sameList(toLines(draftShortTitles), shortTitles.detected) && (
              <Button
                type="button"
                variant="link"
                size="xs"
                className="h-auto p-0"
                onClick={() => setDraftShortTitles(shortTitles.detected.join("\n"))}
              >
                Use automatic
              </Button>
            )}
          </FieldDescription>
        </Field>
      )}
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

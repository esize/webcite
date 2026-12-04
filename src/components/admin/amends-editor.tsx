"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { setAmends } from "@/admin/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { readCitation } from "@/content/claims";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

type Option = { threadId: number; title: string };

/** Lets an admin uncheck documents an amendment bill only mentions, or add ones it amends. */
export function AmendsEditor({
  threadId,
  options,
  selected,
  isCorrected,
}: {
  threadId: number;
  options: Option[];
  selected: number[];
  isCorrected: boolean;
}) {
  const { run, isPending, error } = useAdminAction();
  const [list, setList] = useState<Option[]>(options);
  const [checked, setChecked] = useState(new Set(selected));
  const [draft, setDraft] = useState("");
  const added = parseThreadReference(draft);

  const toggle = (id: number) => {
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setChecked(next);
  };

  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label" className="mb-0">
        Amends
      </FieldLegend>
      <ul className="flex flex-col gap-1.5">
        {list.length === 0 && <li className="text-muted-foreground">No linked documents.</li>}
        {list.map((option) => (
          <li key={option.threadId}>
            <Field orientation="horizontal" className="items-start">
              <Checkbox
                id={`amends-${option.threadId}`}
                checked={checked.has(option.threadId)}
                onCheckedChange={() => toggle(option.threadId)}
              />
              <FieldLabel htmlFor={`amends-${option.threadId}`} className="font-normal">
                {option.title}
              </FieldLabel>
            </Field>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!added || added === threadId) return;
          if (!list.some((option) => option.threadId === added)) setList([...list, { threadId: added, title: `Thread #${added}` }]);
          setChecked(new Set(checked).add(added));
          setDraft("");
        }}
      >
        <Input
          aria-label="Add a document by thread ID or forum link"
          placeholder="Thread ID or forum link"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" size="icon" variant="outline" aria-label="Add document" disabled={!added || added === threadId}>
          <Plus />
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-1.5">
        <SaveButton
          isPending={isPending}
          onClick={() => run(() => setAmends(threadId, list.flatMap((option) => (checked.has(option.threadId) ? [option.threadId] : []))))}
        >
          Save amends list
        </SaveButton>
        {isCorrected && (
          <Button size="xs" variant="ghost" disabled={isPending} onClick={() => run(() => setAmends(threadId, null))}>
            Use automatic
          </Button>
        )}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </FieldSet>
  );
}

/** A thread ID from "123" or a forum link such as ".../threads/sample-act.123/". */
export function parseThreadReference(text: string): number | null {
  const value = text.trim();
  if (/^\d+$/.test(value)) return Number(value) || null;
  return readCitation(value, "").threadId;
}

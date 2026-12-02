"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { setAmends } from "@/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readCitation } from "@/content/claims";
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
    <div className="flex flex-col gap-2">
      <h3 className="font-medium">Amends</h3>
      <ul className="flex flex-col gap-1">
        {list.length === 0 && <li className="text-muted-foreground">No linked documents.</li>}
        {list.map((option) => (
          <li key={option.threadId}>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={checked.has(option.threadId)}
                onChange={() => toggle(option.threadId)}
              />
              <span className="min-w-0 flex-1">{option.title}</span>
            </label>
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
        <Button type="submit" size="icon-sm" variant="outline" aria-label="Add document" disabled={!added || added === threadId}>
          <Plus />
        </Button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => run(() => setAmends(threadId, list.flatMap((option) => (checked.has(option.threadId) ? [option.threadId] : []))))}
        >
          Save amends list
        </Button>
        {isCorrected && (
          <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run(() => setAmends(threadId, null))}>
            Use the links found
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** A thread ID from "123" or a forum link such as ".../threads/sample-act.123/". */
export function parseThreadReference(text: string): number | null {
  const value = text.trim();
  if (/^\d+$/.test(value)) return Number(value) || null;
  return readCitation(value, "").threadId;
}

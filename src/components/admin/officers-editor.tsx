"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { setOfficers } from "@/admin/actions";
import type { Officer } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { isSamePerson } from "@/content/participants";
import { AddPerson } from "./add-person";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

/** Who decides or presides over a Case. Starts from the admin's list, or the suggested one. */
export function OfficersEditor({
  threadId,
  officers,
  suggested,
  posters,
}: {
  threadId: number;
  officers: Officer[] | undefined;
  suggested: Officer[];
  posters: Officer[];
}) {
  const { run, isPending, error } = useAdminAction();
  const [list, setList] = useState<Officer[]>(officers ?? suggested);
  const available = posters.filter((poster) => !list.some((officer) => isSamePerson(officer, poster)));

  return (
    <div className="flex flex-col gap-3">
      {!officers && suggested.length > 0 && (
        <FieldDescription className="text-xs">Suggested from who posted verdicts. Save to confirm.</FieldDescription>
      )}
      {list.length > 0 && (
        <ul className="flex flex-col gap-1">
          {list.map((officer, index) => (
            <li key={`${officer.name}-${index}`} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {officer.name}
                {officer.forumUserId && <span className="text-muted-foreground"> · #{officer.forumUserId}</span>}
              </span>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove ${officer.name}`}
                onClick={() => setList(list.filter((_, position) => position !== index))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">Add someone who posted in this Case:</p>
          <div className="flex flex-wrap gap-1.5">
            {available.map((poster) => (
              <Button
                key={`${poster.forumUserId ?? ""}-${poster.name}`}
                size="xs"
                variant="outline"
                aria-label={`Add ${poster.name}`}
                onClick={() => setList([...list, poster])}
              >
                <Plus data-icon="inline-start" />
                {poster.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <AddPerson label="officer" onAdd={(person) => setList([...list, person])} />
      <SaveButton isPending={isPending} onClick={() => run(() => setOfficers(threadId, list))}>
        Save officers
      </SaveButton>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

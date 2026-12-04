"use client";

import { useState } from "react";
import { setParticipants } from "@/admin/actions";
import type { Officer, Participant } from "@/admin/corrections";
import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isSamePerson, SUGGESTED_ROLES } from "@/content/participants";
import { AddPerson } from "./add-person";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

/** Gives roles such as Plaintiff or Defendant to the people in a Case. An empty role leaves someone out. */
export function ParticipantsEditor({
  threadId,
  participants,
  posters,
}: {
  threadId: number;
  participants: Participant[];
  posters: Officer[];
}) {
  const { run, isPending, error } = useAdminAction();
  const [rows, setRows] = useState<Participant[]>(() => [
    ...participants,
    ...posters
      .filter((poster) => !participants.some((participant) => isSamePerson(participant, poster)))
      .map((poster) => ({ ...poster, role: "" })),
  ]);

  const setRole = (index: number, role: string) =>
    setRows(rows.map((row, position) => (position === index ? { ...row, role } : row)));

  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label" className="mb-0">
        Participants
      </FieldLegend>
      <FieldDescription className="text-xs">Give each person a role, or leave it empty to leave them out.</FieldDescription>
      <datalist id="participant-roles">
        {SUGGESTED_ROLES.map((role) => (
          <option key={role} value={role} />
        ))}
      </datalist>
      <ul className="flex flex-col gap-1.5">
        {rows.map((row, index) => (
          <li key={`${row.forumUserId ?? ""}-${row.name}-${index}`} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">
              {row.name}
              {row.forumUserId && <span className="text-muted-foreground"> · #{row.forumUserId}</span>}
            </span>
            <Input
              aria-label={`Role for ${row.name}`}
              placeholder="No role"
              list="participant-roles"
              maxLength={40}
              className="w-40"
              value={row.role}
              onChange={(event) => setRole(index, event.target.value)}
            />
          </li>
        ))}
      </ul>
      <AddPerson label="participant" onAdd={(person) => setRows([...rows, { ...person, role: "" }])} />
      <SaveButton
        isPending={isPending}
        onClick={() =>
          run(() =>
            setParticipants(
              threadId,
              rows.filter((row) => row.role.trim()).map((row) => ({ ...row, role: row.role.trim() })),
            ),
          )
        }
      >
        Save participants
      </SaveButton>
      {error && <FieldError>{error}</FieldError>}
    </FieldSet>
  );
}

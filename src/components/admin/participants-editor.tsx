"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { setParticipants } from "@/admin/actions";
import type { Officer, Participant } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isSamePerson, SUGGESTED_ROLES } from "@/content/participants";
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
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");

  const setRole = (index: number, role: string) =>
    setRows(rows.map((row, position) => (position === index ? { ...row, role } : row)));

  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium">Participants</h3>
      <p className="text-xs text-muted-foreground">Give each person a role, or leave it empty to leave them out.</p>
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
      <div className="flex gap-1.5">
        <Input
          aria-label="Participant name"
          placeholder="Someone else"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <Input
          aria-label="Participant forum user ID"
          placeholder="User ID"
          inputMode="numeric"
          className="w-24"
          value={newId}
          onChange={(event) => setNewId(event.target.value.replace(/\D/g, ""))}
        />
        <Button
          size="icon-sm"
          variant="outline"
          aria-label="Add participant"
          disabled={!newName.trim()}
          onClick={() => {
            setRows([...rows, { name: newName.trim(), forumUserId: newId ? Number(newId) : null, role: "" }]);
            setNewName("");
            setNewId("");
          }}
        >
          <Plus />
        </Button>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={isPending}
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
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

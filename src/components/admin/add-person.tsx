"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { Officer } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A name and optional forum user ID, for adding someone who isn't listed. */
export function AddPerson({ label, onAdd }: { label: string; onAdd: (person: Officer) => void }) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        onAdd({ name: name.trim(), forumUserId: id ? Number(id) : null });
        setName("");
        setId("");
      }}
    >
      <Input aria-label={`New ${label}'s name`} placeholder="Someone else" value={name} onChange={(event) => setName(event.target.value)} />
      <Input
        aria-label={`New ${label}'s forum user ID`}
        placeholder="User ID"
        inputMode="numeric"
        className="w-24"
        value={id}
        onChange={(event) => setId(event.target.value.replace(/\D/g, ""))}
      />
      <Button type="submit" size="icon" variant="outline" aria-label={`Add ${label}`} disabled={!name.trim()}>
        <Plus />
      </Button>
    </form>
  );
}

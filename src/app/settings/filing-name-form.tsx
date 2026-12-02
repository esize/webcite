"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setFilingName } from "@/reader/actions";

export function FilingNameForm({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          await setFilingName(name);
          setSaved(true);
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor="filing-name">Name for filings</FieldLabel>
        <Input
          id="filing-name"
          value={name}
          maxLength={100}
          onChange={(event) => {
            setName(event.target.value);
            setSaved(false);
          }}
        />
        <FieldDescription>Your in-game name. Webcite fills it in when you draft a filing.</FieldDescription>
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={isPending}>
          Save
        </Button>
        {saved && (
          <p role="status" className="text-sm text-muted-foreground">
            Saved.
          </p>
        )}
      </div>
    </form>
  );
}

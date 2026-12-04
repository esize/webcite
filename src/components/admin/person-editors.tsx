"use client";

import { ArrowRightLeft, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addPersonAlias, mergePerson, movePersonAlias, removePersonAlias, setDisplayName, setKind } from "@/admin/people-actions";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { PLATFORM_LABELS, type PersonOption, TYPED_PLATFORMS, type TypedPlatform } from "@/content/people";
import type { PersonKind } from "@/content/roles";
import { PersonPicker } from "./person-picker";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

type Alias = { aliasId: number; platform: keyof typeof PLATFORM_LABELS; name: string; forumUserId: number | null };

/** Which name and kind a Person is shown with. */
export function PersonFacts({
  personId,
  displayName,
  kind,
  names,
}: {
  personId: number;
  displayName: string;
  kind: PersonKind;
  names: string[];
}) {
  const { run, isPending, error } = useAdminAction();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2">
        <NativeSelect
          aria-label="Shown as"
          size="sm"
          value={displayName}
          disabled={isPending}
          onChange={(event) => run(() => setDisplayName(personId, event.target.value))}
        >
          {[...new Set([displayName, ...names])].map((name) => (
            <NativeSelectOption key={name} value={name}>
              Shown as {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Kind" size="sm" value={kind} disabled={isPending} onChange={(event) => run(() => setKind(personId, event.target.value))}>
          <NativeSelectOption value="individual">Individual</NativeSelectOption>
          <NativeSelectOption value="organization">Organization</NativeSelectOption>
        </NativeSelect>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

/** Removes a typed name, or moves any name to another Person. */
export function AliasControls({ personId, alias }: { personId: number; alias: Alias }) {
  const { run, isPending, error } = useAdminAction();
  const [isOpen, setIsOpen] = useState(false);
  const move = (targetId: number | null) => {
    setIsOpen(false);
    run(() => movePersonAlias(personId, alias.aliasId, targetId, alias.forumUserId));
  };
  return (
    <span className="inline-flex items-center gap-0.5">
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <Hint label="Move to another Person">
          <PopoverTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`Move ${alias.name} to another Person`} disabled={isPending} />}>
            <ArrowRightLeft />
          </PopoverTrigger>
        </Hint>
        <PopoverContent align="start" className="w-[min(24rem,calc(100vw-1.5rem))]">
          <PopoverHeader>
            <PopoverTitle>Move &ldquo;{alias.name}&rdquo;</PopoverTitle>
            <PopoverDescription className="text-xs">
              {alias.forumUserId
                ? "Every name of this forum account moves with it, and so do its posts."
                : "Use this when the name belongs to someone else."}
            </PopoverDescription>
          </PopoverHeader>
          <PersonPicker label="Move to" exclude={[personId]} allowCreate={false} onChoose={(person) => move(person.personId)} />
          <Button size="sm" variant="outline" onClick={() => move(null)}>
            Move to a new Person
          </Button>
        </PopoverContent>
      </Popover>
      {alias.platform !== "forum" && (
        <Hint label="Remove">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${alias.name}`}
            disabled={isPending}
            onClick={() => run(() => removePersonAlias(personId, alias.aliasId))}
          >
            <Trash2 />
          </Button>
        </Hint>
      )}
      {error && <FieldError className="text-xs">{error}</FieldError>}
    </span>
  );
}

export function AddAliasForm({ personId }: { personId: number }) {
  const { run, isPending, error } = useAdminAction();
  const [platform, setPlatform] = useState<TypedPlatform>("discord");
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        run(async () => {
          const result = await addPersonAlias(personId, { platform, name });
          if ("ok" in result) setName("");
          return result;
        });
      }}
    >
      <div className="flex gap-1.5">
        <NativeSelect aria-label="Where the name is used" size="sm" value={platform} onChange={(event) => setPlatform(event.target.value as TypedPlatform)}>
          {TYPED_PLATFORMS.map((option) => (
            <NativeSelectOption key={option} value={option}>
              {PLATFORM_LABELS[option]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Input aria-label="New name" placeholder="Another name they go by" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        <SaveButton type="submit" isPending={isPending} disabled={!name.trim()}>
          <Plus data-icon="inline-start" /> Add
        </SaveButton>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </form>
  );
}

/** Merges this Person into another. Their names and Cases move; links to this page redirect. */
export function MergeForm({ personId, displayName }: { personId: number; displayName: string }) {
  const { run, isPending, error } = useAdminAction();
  const [target, setTarget] = useState<PersonOption | null>(null);
  if (!target) return <PersonPicker label="Merge into" exclude={[personId]} allowCreate={false} onChoose={setTarget} />;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <p>
        Merge <span className="font-medium">{displayName}</span> into <span className="font-medium">{target.displayName}</span>? Every name moves to{" "}
        {target.displayName}, and this can&apos;t be undone, though names can be moved back.
      </p>
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => setTarget(null)}>
          Cancel
        </Button>
        <SaveButton isPending={isPending} variant="destructive" onClick={() => run(() => mergePerson(personId, target.personId))}>
          Merge
        </SaveButton>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

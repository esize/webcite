"use client";

import { Building2, Plus, User } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPerson, findPeople } from "@/admin/people-actions";
import { ResultItem, SearchNote } from "@/components/command-steps";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { FieldError } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PLATFORM_LABELS, type PersonOption, TYPED_PLATFORMS, type TypedPlatform } from "@/content/people";
import type { PersonKind } from "@/content/roles";

const SEARCH_DELAY = 200;

function usePeopleSearch(query: string) {
  const [found, setFound] = useState<{ query: string; people: PersonOption[] }>({ query: "", people: [] });
  const [isSearching, startSearching] = useTransition();
  const latest = useRef(0);
  const text = query.trim();

  useEffect(() => {
    const request = ++latest.current;
    if (text.length < 2) return;
    const timer = setTimeout(() => {
      startSearching(async () => {
        const people = await findPeople(text).catch(() => []);
        if (request === latest.current) setFound({ query: text, people });
      });
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [text]);

  const isCurrent = text.length >= 2 && found.query === text;
  return { people: isCurrent ? found.people : [], isSearching: isSearching || (text.length >= 2 && !isCurrent) };
}

export const describeAliases = (person: PersonOption) =>
  person.aliases.map((alias) => `${PLATFORM_LABELS[alias.platform]}: ${alias.name}`).join(" · ");

/**
 * Finds a Person by any name they go by, on any platform, or creates one.
 * Forum user IDs come only from posts, so nobody types one.
 */
export function PersonPicker({
  label,
  initialQuery = "",
  exclude = [],
  allowCreate = true,
  onChoose,
}: {
  label: string;
  initialQuery?: string;
  exclude?: number[];
  allowCreate?: boolean;
  onChoose: (person: PersonOption) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [creating, setCreating] = useState(false);
  const { people, isSearching } = usePeopleSearch(query);
  const shown = people.filter((person) => !exclude.includes(person.personId));
  const text = query.trim();

  if (creating) {
    return (
      <CreatePersonForm
        name={text}
        onCancel={() => setCreating(false)}
        onCreate={(person) => {
          setCreating(false);
          setQuery("");
          onChoose(person);
        }}
      />
    );
  }

  return (
    <Command shouldFilter={false} loop className="rounded-lg border">
      <CommandInput aria-label={label} placeholder="Search any name: forum, Discord, in-game, legal" value={query} onValueChange={setQuery} />
      <CommandList className="max-h-56">
        {text.length >= 2 ? (
          <CommandGroup>
            {shown.map((person) => (
              <ResultItem
                key={person.personId}
                value={`person:${person.personId}`}
                icon={person.kind === "organization" ? Building2 : User}
                title={person.displayName}
                detail={describeAliases(person)}
                onSelect={() => {
                  setQuery("");
                  onChoose(person);
                }}
              />
            ))}
            {shown.length === 0 && <SearchNote isSearching={isSearching} empty="No one goes by that name." />}
            {allowCreate && (
              <CommandItem value="create" onSelect={() => setCreating(true)}>
                <Plus className="text-muted-foreground" /> Create a Person named &ldquo;{text}&rdquo;
              </CommandItem>
            )}
          </CommandGroup>
        ) : (
          <p className="px-3 py-3 text-sm text-muted-foreground">Type at least two letters of a name.</p>
        )}
      </CommandList>
    </Command>
  );
}

function CreatePersonForm({
  name,
  onCancel,
  onCreate,
}: {
  name: string;
  onCancel: () => void;
  onCreate: (person: PersonOption) => void;
}) {
  const [kind, setKind] = useState<PersonKind>("individual");
  const [platform, setPlatform] = useState<TypedPlatform>("legal");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await createPerson({ name, platform, kind }).catch(() => ({ error: "The Person couldn't be created." }));
          if ("error" in result) return setError(result.error);
          onCreate(result);
        });
      }}
    >
      <p className="text-sm">
        Create <span className="font-medium">{name}</span>
      </p>
      <div className="flex gap-1.5">
        <NativeSelect aria-label="Kind" size="sm" className="w-full" value={kind} onChange={(event) => setKind(event.target.value as PersonKind)}>
          <NativeSelectOption value="individual">Individual</NativeSelectOption>
          <NativeSelectOption value="organization">Organization</NativeSelectOption>
        </NativeSelect>
        <NativeSelect
          aria-label="Where this name is used"
          size="sm"
          className="w-full"
          value={platform}
          onChange={(event) => setPlatform(event.target.value as TypedPlatform)}
        >
          {TYPED_PLATFORMS.map((option) => (
            <NativeSelectOption key={option} value={option}>
              {PLATFORM_LABELS[option]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isPending}>
          Create
        </Button>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </form>
  );
}

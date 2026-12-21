"use client";

import { Landmark } from "lucide-react";
import { useCallback, useState } from "react";
import { ResultItem, SearchNote } from "@/components/command-steps";
import { Command, CommandGroup, CommandInput, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { TOWNS, type TownKey } from "@/content/towns";
import { findActs } from "@/drafting/cite-actions";
import { PICKER_WIDTH, useDocumentSearch } from "./citation-picker";
import type { Anchor } from "./document-editor";

/** Finds an Act of Congress in force to amend, or one of a Town's documents for a Town's bill. */
export function AmendPicker({
  town,
  open,
  anchor,
  finalFocus,
  onClose,
  onChoose,
}: {
  town: TownKey | null;
  open: boolean;
  anchor: Anchor;
  finalFocus: () => HTMLElement | boolean;
  onClose: () => void;
  onChoose: (threadId: number) => void;
}) {
  const [query, setQuery] = useState("");
  const search = useCallback((text: string) => findActs(text, town), [town]);
  const { documents: acts, isSearching } = useDocumentSearch(search, query);
  const name = town ? TOWNS[town].name : null;

  return (
    <Popover
      open={open}
      onOpenChange={(isOpen) => {
        if (isOpen) return;
        setQuery("");
        onClose();
      }}
      modal="trap-focus"
    >
      <PopoverContent anchor={anchor} align="start" finalFocus={finalFocus} className={PICKER_WIDTH}>
        <PopoverHeader className="border-b px-3 py-2.5">
          <PopoverTitle>Amend an Act</PopoverTitle>
          <PopoverDescription className="text-xs">
            {name ? `Find one of ${name}'s Acts of Council, or its charter, constitution or bylaws.` : "Find an Act of Congress in force."} You&apos;ll
            edit its text, and the bill is written from your changes.
          </PopoverDescription>
        </PopoverHeader>
        <Command shouldFilter={false} loop>
          <CommandInput autoFocus aria-label="Search Acts" placeholder={name ? `Search ${name}'s laws` : "Search Acts of Congress"} value={query} onValueChange={setQuery} />
          <CommandList className="max-h-[min(50svh,22rem)]">
            {query.trim().length >= 2 ? (
              <CommandGroup heading="Acts">
                {acts.map((act) => (
                  <ResultItem
                    key={act.threadId}
                    value={`act:${act.threadId}`}
                    icon={Landmark}
                    title={act.title}
                    detail={act.kindLabel}
                    onSelect={() => {
                      setQuery("");
                      onChoose(act.threadId);
                    }}
                  />
                ))}
                {acts.length === 0 && <SearchNote isSearching={isSearching} empty={name ? `None of ${name}'s laws match.` : "No Acts in force match."} />}
              </CommandGroup>
            ) : (
              <p className="px-3 py-3 text-sm text-muted-foreground">Type the Act&apos;s title or a few words from it.</p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

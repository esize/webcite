"use client";

import { Landmark } from "lucide-react";
import { useState } from "react";
import { ResultItem, SearchNote } from "@/components/command-steps";
import { Command, CommandGroup, CommandInput, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { findActs } from "@/drafting/cite-actions";
import { PICKER_WIDTH, useDocumentSearch } from "./citation-picker";
import type { Anchor } from "./document-editor";

/** Finds an Act of Congress in force to amend. */
export function AmendPicker({
  open,
  anchor,
  finalFocus,
  onClose,
  onChoose,
}: {
  open: boolean;
  anchor: Anchor;
  finalFocus: () => HTMLElement | boolean;
  onClose: () => void;
  onChoose: (threadId: number) => void;
}) {
  const [query, setQuery] = useState("");
  const { documents: acts, isSearching } = useDocumentSearch(findActs, query);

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
            Find an Act of Congress in force. You&apos;ll edit its text, and the bill is written from your changes.
          </PopoverDescription>
        </PopoverHeader>
        <Command shouldFilter={false} loop>
          <CommandInput autoFocus aria-label="Search Acts" placeholder="Search Acts of Congress" value={query} onValueChange={setQuery} />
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
                {acts.length === 0 && <SearchNote isSearching={isSearching} empty="No Acts in force match." />}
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

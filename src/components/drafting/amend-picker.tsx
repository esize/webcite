"use client";

import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { type CiteDocument, findActs } from "@/drafting/cite-actions";
import { Choice } from "./citation-picker";
import type { Anchor } from "./document-editor";

const SEARCH_DELAY = 250;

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
  const [acts, setActs] = useState<CiteDocument[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);

  const reset = () => {
    clearTimeout(timer.current);
    request.current += 1;
    setQuery("");
    setActs([]);
    setIsSearching(false);
  };

  const search = (text: string) => {
    setQuery(text);
    clearTimeout(timer.current);
    const id = ++request.current;
    if (text.trim().length < 2) {
      setActs([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    timer.current = setTimeout(async () => {
      const found = await findActs(text);
      if (request.current !== id) return;
      setActs(found);
      setIsSearching(false);
    }, SEARCH_DELAY);
  };

  const choose = (act: CiteDocument) => {
    reset();
    onChoose(act.threadId);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(isOpen) => {
        if (isOpen) return;
        reset();
        onClose();
      }}
      modal="trap-focus"
    >
      <PopoverContent anchor={anchor} align="start" finalFocus={finalFocus} className="w-[min(28rem,calc(100vw-2rem))]">
        <PopoverHeader>
          <PopoverTitle>Amend an Act</PopoverTitle>
          <PopoverDescription>Find an Act of Congress in force. You&apos;ll edit its text, and the bill is written from your changes.</PopoverDescription>
        </PopoverHeader>
        <Input
          autoFocus
          type="search"
          aria-label="Search Acts"
          placeholder="Search Acts of Congress"
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (acts[0]) choose(acts[0]);
          }}
        />
        {query.trim().length >= 2 && (
          <section aria-label="Acts" aria-busy={isSearching} className="-mx-3 max-h-[40svh] overflow-y-auto">
            {!isSearching && acts.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No Acts in force found.</p>}
            <ul>
              {acts.map((act) => (
                <Choice key={act.threadId} label={act.title} detail={act.kindLabel} onClick={() => choose(act)} />
              ))}
            </ul>
          </section>
        )}
      </PopoverContent>
    </Popover>
  );
}

"use client";

import { ArrowLeft } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { type AddableSection, addableSections, type AmendablePart, type AmendInput } from "@/drafting/amendments";
import { type AmendableAct, amendableAct, type CiteDocument, findDocuments } from "@/drafting/cite-actions";
import { Choice, StatusBadge } from "./citation-picker";
import type { Anchor } from "./document-editor";

const SEARCH_DELAY = 250;

/** Finds an Act and the Part or Section of it to restate in an amendment bill. */
export function AmendPicker({
  open,
  anchor,
  finalFocus,
  onClose,
  onAmend,
}: {
  open: boolean;
  anchor: Anchor;
  finalFocus: () => HTMLElement | boolean;
  onClose: () => void;
  onAmend: (input: AmendInput) => void;
}) {
  const [query, setQuery] = useState("");
  const [documents, setDocuments] = useState<CiteDocument[]>([]);
  const [act, setAct] = useState<AmendableAct | null>(null);
  const [notAmendable, setNotAmendable] = useState(false);
  const [filter, setFilter] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);

  const reset = () => {
    clearTimeout(timer.current);
    request.current += 1;
    setQuery("");
    setDocuments([]);
    setAct(null);
    setNotAmendable(false);
    setFilter("");
    setIsSearching(false);
  };

  const search = (text: string) => {
    setQuery(text);
    setNotAmendable(false);
    clearTimeout(timer.current);
    const id = ++request.current;
    if (text.trim().length < 2) {
      setDocuments([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    timer.current = setTimeout(async () => {
      const found = await findDocuments(text);
      if (request.current !== id) return;
      setDocuments(found);
      setIsSearching(false);
    }, SEARCH_DELAY);
  };

  const choose = async (document: CiteDocument) => {
    const id = ++request.current;
    const result = await amendableAct(document.threadId);
    if (request.current !== id) return;
    setNotAmendable(!result);
    setAct(result);
    setFilter("");
  };

  const amend = (chosen: AmendableAct, part: AmendablePart) => {
    reset();
    onAmend({ title: chosen.document.title, url: chosen.url, label: part.label, blocks: part.blocks, later: chosen.later });
  };

  const add = (chosen: AmendableAct, adding: AddableSection) => {
    reset();
    onAmend({ title: chosen.document.title, url: chosen.url, label: adding.part ?? "", blocks: [], later: chosen.later, adding });
  };

  const words = query.trim().toLowerCase();
  const additions = act ? addableSections(act.parts) : [];
  const parts = act?.parts.filter((part) => `${part.label} ${part.detail}`.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];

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
      <PopoverContent anchor={anchor} align="start" finalFocus={finalFocus} className="w-[min(32rem,calc(100vw-2rem))]">
        <PopoverHeader>
          <PopoverTitle>Amend an Act</PopoverTitle>
          <PopoverDescription>Restates a Part or Section from the Act&apos;s Latest Forum Text, for you to mark changes in.</PopoverDescription>
        </PopoverHeader>
        {act ? (
          <div className="flex min-h-0 flex-col gap-3">
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Back to results" onClick={() => setAct(null)}>
                <ArrowLeft />
              </Button>
              <span className="text-sm font-medium">{act.document.title}</span>
              <StatusBadge status={act.document.status} />
            </div>
            {act.later.length > 0 && (
              <p role="note" className="text-sm text-destructive">
                Posted since this text last changed, so it may not include: {act.later.map((item) => item.title).join(", ")}.
              </p>
            )}
            {act.parts.length > 6 && (
              <Input
                autoFocus
                aria-label="Filter sections"
                placeholder="Filter sections, such as § 2"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            )}
            {act.parts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Webcite couldn&apos;t find numbered Parts or Sections in this Act.</p>
            ) : (
              <ul aria-label="Parts to amend" className="-mx-3 max-h-[40svh] overflow-y-auto">
                {!filter.trim() &&
                  additions.map((adding) => (
                    <Choice
                      key={`add ${adding.part}`}
                      label={adding.part ? `Add a Section to ${adding.part}` : "Add a Section"}
                      detail={`After Section ${adding.after}, as Section ${adding.number}`}
                      onClick={() => add(act, adding)}
                    />
                  ))}
                {/* An Act's own numbering can repeat a label, so the position keeps each one apart. */}
                {parts.map((part, index) => (
                  <Choice key={`${index} ${part.label}`} label={part.label} detail={part.detail} onClick={() => amend(act, part)} />
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-col gap-3">
            <Input
              autoFocus
              type="search"
              aria-label="Search Acts"
              placeholder="Search Acts"
              value={query}
              onChange={(event) => search(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (documents[0]) void choose(documents[0]);
              }}
            />
            {notAmendable && <p className="text-sm text-destructive">Only Acts and other legislation can be amended.</p>}
            {words.length >= 2 && (
              <section aria-label="Documents" aria-busy={isSearching} className="-mx-3 max-h-[40svh] overflow-y-auto">
                {!isSearching && documents.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No documents found.</p>}
                <ul>
                  {documents.map((document) => (
                    <Choice key={document.threadId} label={document.title} detail={document.kindLabel} onClick={() => void choose(document)}>
                      <StatusBadge status={document.status} />
                    </Choice>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

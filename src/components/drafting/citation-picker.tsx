"use client";

import { ArrowLeft } from "lucide-react";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import type { CitationTarget } from "@/content/citations";
import {
  type CiteDocument,
  type CiteOption,
  citeOptions,
  findDocuments,
  type SavedCite,
  savedCites,
} from "@/drafting/cite-actions";
import type { Anchor } from "./document-editor";

const SEARCH_DELAY = 250;

type Chosen = { document: CiteDocument; options: CiteOption[] };

export function Choice({ label, detail, onClick, children }: { label: string; detail?: string; onClick: () => void; children?: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        className="flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
        onClick={onClick}
      >
        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {label}
          {children}
        </span>
        {detail && <span className="line-clamp-2 text-xs text-muted-foreground">{detail}</span>}
      </button>
    </li>
  );
}

export function StatusBadge({ status }: { status: string | null }) {
  if (!status) return null;
  return <Badge variant="destructive">{status}</Badge>;
}

/**
 * Finds a document and the section or post to cite, or one of the Reader's
 * Saved Citations. Citations link only to the forum (ADR 0002).
 */
export function CitationPicker({
  open,
  anchor,
  finalFocus,
  onClose,
  onInsert,
}: {
  open: boolean;
  anchor: Anchor;
  finalFocus: () => HTMLElement | boolean;
  onClose: () => void;
  onInsert: (target: CitationTarget) => void;
}) {
  const [query, setQuery] = useState("");
  const [documents, setDocuments] = useState<CiteDocument[]>([]);
  const [saved, setSaved] = useState<SavedCite[] | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [filter, setFilter] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);

  const reset = () => {
    clearTimeout(timer.current);
    request.current += 1;
    setQuery("");
    setDocuments([]);
    setChosen(null);
    setFilter("");
    setIsSearching(false);
  };

  const onOpenChange = (isOpen: boolean) => {
    if (isOpen) return;
    reset();
    onClose();
  };

  const loadSaved = () => {
    if (saved) return;
    void savedCites().then(setSaved);
  };

  const search = (text: string) => {
    setQuery(text);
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
    const result = await citeOptions(document.threadId);
    if (request.current !== id || !result) return;
    setChosen(result);
    setFilter("");
  };

  const insert = (target: CitationTarget) => {
    reset();
    onInsert(target);
  };

  const words = query.trim().toLowerCase();
  const savedMatches = (saved ?? []).filter((item) => !words || `${item.label} ${item.note}`.toLowerCase().includes(words));
  const options = chosen?.options.filter((option) => `${option.label} ${option.detail}`.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];

  return (
    <Popover open={open} onOpenChange={onOpenChange} modal="trap-focus">
      <PopoverContent anchor={anchor} align="start" finalFocus={finalFocus} className="w-[min(32rem,calc(100vw-2rem))]">
        <PopoverHeader>
          <PopoverTitle>Insert a citation</PopoverTitle>
          <PopoverDescription>Citations link to the post on the forum.</PopoverDescription>
        </PopoverHeader>
        {chosen ? (
          <div className="flex min-h-0 flex-col gap-3">
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Back to results" onClick={() => setChosen(null)}>
                <ArrowLeft />
              </Button>
              <span className="text-sm font-medium">{chosen.document.title}</span>
              <StatusBadge status={chosen.document.status} />
            </div>
            {chosen.document.status && (
              <p role="note" className="text-sm text-destructive">
                This document is {chosen.document.status.toLowerCase()}. Check it is still the law you mean to cite.
              </p>
            )}
            {chosen.options.length > 6 && (
              <Input
                autoFocus
                aria-label="Filter sections"
                placeholder="Filter sections, such as § 2"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            )}
            <ul aria-label="Parts to cite" className="-mx-3 max-h-[40svh] overflow-y-auto">
              {/* An Act's own numbering can repeat a label, so the position keeps each one apart. */}
              {options.map((option, index) => (
                <Choice key={`${index} ${option.label}`} label={option.label} detail={option.detail} onClick={() => insert(option.target)} />
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex min-h-0 flex-col gap-3">
            <Input
              autoFocus
              type="search"
              aria-label="Search documents"
              placeholder="Search Acts, Cases and Orders"
              value={query}
              onFocus={loadSaved}
              onChange={(event) => search(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (documents[0]) void choose(documents[0]);
              }}
            />
            <div className="-mx-3 flex max-h-[40svh] flex-col gap-3 overflow-y-auto">
              {savedMatches.length > 0 && (
                <section aria-label="Saved Citations">
                  <h3 className="px-3 text-xs font-medium text-muted-foreground">Saved Citations</h3>
                  <ul>
                    {savedMatches.slice(0, 5).map((item) => (
                      <Choice key={item.id} label={item.label} detail={item.note} onClick={() => insert(item.target)} />
                    ))}
                  </ul>
                </section>
              )}
              {words.length >= 2 && (
                <section aria-label="Documents" aria-busy={isSearching}>
                  <h3 className="px-3 text-xs font-medium text-muted-foreground">Documents</h3>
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
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

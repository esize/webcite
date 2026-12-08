"use client";

import { Bookmark, FileText, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Loading, ResultItem, SearchNote, StepHeader } from "@/components/command-steps";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandList } from "@/components/ui/command";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sameName } from "@/content/short-titles";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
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
export const PICKER_WIDTH = "w-[min(26rem,calc(100vw-1.5rem))] gap-0 p-0";

type Chosen = { document: CiteDocument; options: CiteOption[] };

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return null;
  return <Badge variant="destructive">{status}</Badge>;
}

/** Searches documents on the server as the words change, keeping only the latest answer. */
export function useDocumentSearch(find: (text: string) => Promise<CiteDocument[]>, query: string) {
  const [found, setFound] = useState<{ query: string; documents: CiteDocument[] }>({ query: "", documents: [] });
  const [isSearching, startSearching] = useTransition();
  const latest = useRef(0);
  const text = query.trim();

  useEffect(() => {
    const request = ++latest.current;
    if (text.length < 2) return;
    const timer = setTimeout(() => {
      startSearching(async () => {
        const documents = await find(text).catch(() => []);
        if (request === latest.current) setFound({ query: text, documents });
      });
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [find, text]);

  return { documents: text.length >= 2 && found.query ? found.documents : [], isSearching: isSearching || (text.length >= 2 && found.query !== text) };
}

/**
 * Finds a document and the section or post to cite, or one of the Reader's
 * saved citations. Citations link only to the forum (ADR 0002).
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
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [opening, setOpening] = useState<CiteDocument | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const request = useRef(0);

  const reset = () => {
    request.current += 1;
    setQuery("");
    setChosen(null);
    setOpening(null);
    setOpenError(null);
  };

  const choose = async (document: CiteDocument) => {
    const id = ++request.current;
    setOpening(document);
    setOpenError(null);
    const result = await citeOptions(document.threadId).catch(() => null);
    if (request.current !== id) return;
    setOpening(null);
    if (result) setChosen(result);
    else setOpenError(`Couldn't open ${document.title}. Try again.`);
  };

  const insert = (target: CitationTarget) => {
    reset();
    onInsert(target);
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
      <PopoverContent anchor={anchor} align="start" finalFocus={finalFocus} className={PICKER_WIDTH}>
        {chosen ? (
          <PartStep chosen={chosen} query={query} onBack={() => setChosen(null)} onInsert={insert} />
        ) : opening ? (
          <>
            <PickerHeader />
            <Loading label={`Opening ${opening.title}…`} />
          </>
        ) : (
          <SearchStep query={query} onQuery={setQuery} error={openError} onChoose={(document) => void choose(document)} onInsert={insert} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function PickerHeader() {
  return (
    <PopoverHeader className="border-b px-3 py-2.5">
      <PopoverTitle>Insert a citation</PopoverTitle>
      <PopoverDescription className="text-xs">Citations link to the post on the forum.</PopoverDescription>
    </PopoverHeader>
  );
}

function SearchStep({
  query,
  onQuery,
  error,
  onChoose,
  onInsert,
}: {
  query: string;
  onQuery: (query: string) => void;
  error: string | null;
  onChoose: (document: CiteDocument) => void;
  onInsert: (target: CitationTarget) => void;
}) {
  const [saved, setSaved] = useState<SavedCite[] | null>(null);
  const { documents, isSearching } = useDocumentSearch(findDocuments, query);
  const words = query.trim().toLowerCase();
  const savedMatches = (saved ?? []).filter((item) => !words || `${item.label} ${item.note}`.toLowerCase().includes(words)).slice(0, 5);

  useEffect(() => {
    let isCurrent = true;
    savedCites()
      .then((items) => isCurrent && setSaved(items))
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, []);

  return (
    <>
      <PickerHeader />
      <Command shouldFilter={false} loop>
        <CommandInput
          autoFocus
          aria-label="Search documents"
          placeholder="Search Acts, Cases and Orders"
          value={query}
          onValueChange={onQuery}
        />
        {error && (
          <p role="alert" className="px-3 pt-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <CommandList className="max-h-[min(50svh,22rem)]">
          {savedMatches.length > 0 && (
            <CommandGroup heading="Saved citations">
              {savedMatches.map((item) => (
                <ResultItem
                  key={item.id}
                  value={`saved:${item.id}`}
                  icon={Bookmark}
                  title={item.label}
                  detail={item.note || undefined}
                  onSelect={() => onInsert(item.target)}
                />
              ))}
            </CommandGroup>
          )}
          {words.length >= 2 && (
            <CommandGroup heading="Documents">
              {documents.map((document) => (
                <ResultItem
                  key={document.threadId}
                  value={`document:${document.threadId}`}
                  icon={FileText}
                  title={document.title}
                  detail={document.kindLabel}
                  onSelect={() => onChoose(document)}
                >
                  <StatusBadge status={document.status} />
                </ResultItem>
              ))}
              {documents.length === 0 && <SearchNote isSearching={isSearching} empty="No documents match." />}
            </CommandGroup>
          )}
          {words.length < 2 && savedMatches.length === 0 && (
            <p className="px-3 py-3 text-sm text-muted-foreground">Type a title or a few words from the document.</p>
          )}
        </CommandList>
      </Command>
    </>
  );
}

function PartStep({
  chosen,
  query,
  onBack,
  onInsert,
}: {
  chosen: Chosen;
  query: string;
  onBack: () => void;
  onInsert: (target: CitationTarget) => void;
}) {
  const [filter, setFilter] = useState("");
  const { document, options } = chosen;
  const shortTitles = document.shortTitles ?? [];
  // Searching by a Short Title, such as "RCEA", cites by it.
  const [citeAs, setCiteAs] = useState(shortTitles.find((name) => sameName(name, query)) ?? document.title);
  return (
    <>
      <PopoverTitle className="sr-only">Insert a citation</PopoverTitle>
      <StepHeader title={document.title} onBack={onBack}>
        <StatusBadge status={document.status} />
      </StepHeader>
      {document.status && (
        <Alert role="note" variant="destructive" className="m-2 mb-0 w-auto">
          <TriangleAlert />
          <AlertDescription className="text-xs">
            This document is {document.status.toLowerCase()}. Check it is still the law you mean to cite.
          </AlertDescription>
        </Alert>
      )}
      {shortTitles.length > 0 && (
        <div className="flex flex-col gap-1 border-b px-3 py-2">
          <p id="picker-cite-as" className="text-xs text-muted-foreground">
            Cite as
          </p>
          <ToggleGroup
            aria-labelledby="picker-cite-as"
            variant="outline"
            size="sm"
            spacing={0}
            className="flex-wrap"
            value={[citeAs]}
            onValueChange={(values: string[]) => values[0] && setCiteAs(values[0])}
          >
            {[document.title, ...shortTitles].map((name) => (
              <ToggleGroupItem key={name} value={name} className="h-auto min-h-7 py-1 whitespace-normal">
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}
      <Command loop>
        <CommandInput
          autoFocus
          aria-label="Filter parts"
          placeholder="Filter, such as § 2"
          value={filter}
          onValueChange={setFilter}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !filter) onBack();
          }}
        />
        <CommandList className="max-h-[min(50svh,22rem)]" aria-label="Parts to cite">
          <CommandEmpty>No parts match.</CommandEmpty>
          <CommandGroup>
            {/* An Act's own numbering can repeat a label, so the position keeps each one apart. */}
            {options.map((option, index) => (
              <ResultItem
                key={`${index} ${option.label}`}
                value={`${index} ${option.label} ${option.detail}`}
                title={option.label}
                detail={option.detail}
                onSelect={() => onInsert({ ...option.target, title: citeAs })}
              />
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </>
  );
}

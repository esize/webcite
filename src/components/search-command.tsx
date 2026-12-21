"use client";

import {
  Archive,
  ArrowRight,
  Bookmark,
  Building2,
  Clock,
  FilePlus,
  FileText,
  Landmark,
  LayoutTemplate,
  ShieldCheck,
  Library,
  type LucideIcon,
  Scale,
  ScrollText,
  Search,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { recordQuickSearch, type Suggestion, suggest } from "@/app/search/actions";
import { openNewDraft } from "@/components/new-draft-menu";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";

const ICONS: Record<string, LucideIcon> = {
  all: Library,
  legislation: Landmark,
  court: Scale,
  executive_order: ScrollText,
  archive: Archive,
  town: Building2,
};

/** Opens the header's New draft menu instead of going to a page. */
const NEW_DRAFT = "new-draft";

type Place = { label: string; href: string; icon: LucideIcon; collection?: string; keywords?: string[] };

const PLACES: Place[] = [
  { label: "Browse everything", href: "/browse", icon: Library, collection: "all" },
  { label: "Legislation", href: "/browse?kind=legislation", icon: Landmark, collection: "legislation", keywords: ["acts", "laws", "bills"] },
  { label: "Cases", href: "/browse?kind=court", icon: Scale, collection: "court", keywords: ["court", "lawsuits"] },
  { label: "Executive Orders", href: "/browse?kind=executive_order", icon: ScrollText, collection: "executive_order" },
  { label: "Congress Archive", href: "/browse?kind=archive", icon: Archive, collection: "archive", keywords: ["repealed"] },
  { label: "Towns", href: "/browse?kind=town", icon: Building2, collection: "town", keywords: ["willow", "oakridge", "aventura", "council", "bylaws"] },
  { label: "Drafts", href: "/drafts", icon: FileText, keywords: ["filings", "editor"] },
  { label: "New draft", href: NEW_DRAFT, icon: FilePlus, keywords: ["template", "write", "file"] },
  { label: "Saved", href: "/saved", icon: Bookmark, keywords: ["bookmarks", "citations"] },
];

const noSubscribe = () => () => {};

const OPEN_EVENT = "webcite:search";

/** Opens the header's search palette. */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

const RECENT_KEY = "webcite:recent-searches";
const RECENT_LIMIT = 5;

function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  } catch {
    // Private windows can refuse storage; recent searches are only a convenience.
  }
}

const matches = (place: Place, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [place.label, ...(place.keywords ?? [])].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
};

/** Whether a key press is going into a text field, where "/" should type. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * The header's search: a button that opens a palette with ⌘K, Ctrl+K or "/".
 * It suggests documents as you type, goes to the full search on Enter, and
 * offers recent searches and the site's main pages.
 */
export function SearchCommand({ canEditTemplates }: { canEditTemplates: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setSuggestions] = useState<{ query: string; items: Suggestion[] }>({ query: "", items: [] });
  const [recent, setRecent] = useState<string[]>([]);
  const isMac = useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => true,
  );
  const [isLoading, startLoading] = useTransition();
  const latest = useRef(0);

  // Whether the palette is open, for the shortcut to toggle it while it is still animating closed.
  const isOpen = useRef(false);
  const changeOpen = (value: boolean) => {
    isOpen.current = value;
    if (value) setRecent(readRecent());
    else setQuery("");
    setOpen(value);
  };

  useEffect(() => {
    const openWith = (value: boolean) => {
      isOpen.current = value;
      if (value) setRecent(readRecent());
      else setQuery("");
      setOpen(value);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openWith(!isOpen.current);
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target)) {
        event.preventDefault();
        openWith(true);
      }
    };
    const onOpen = () => openWith(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    const text = query.trim();
    const request = ++latest.current;
    if (text.length < 2) return;
    const timer = setTimeout(() => {
      startLoading(async () => {
        const found = await suggest(text).catch(() => []);
        if (request === latest.current) setSuggestions({ query: text, items: found });
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  // The New draft menu opens once the palette has closed, so the palette's focus return doesn't close it.
  const isNewDraftNext = useRef(false);
  const go = (href: string) => {
    changeOpen(false);
    if (href === NEW_DRAFT) isNewDraftNext.current = true;
    else router.push(href);
  };

  const pick = (href: string) => {
    void recordQuickSearch().catch(() => undefined);
    go(href);
  };

  const search = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    writeRecent([trimmed, ...readRecent().filter((item) => item.toLowerCase() !== trimmed.toLowerCase())]);
    go(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const forget = (text: string) => {
    const list = readRecent().filter((item) => item !== text);
    writeRecent(list);
    setRecent(list);
  };

  const text = query.trim();
  // Suggestions for an earlier query stay while the next load, but not once the query is too short.
  const suggestions = text.length >= 2 && found.query ? found.items : [];
  const places = [...PLACES, ...(canEditTemplates
      ? [
          { label: "Templates", href: "/templates", icon: LayoutTemplate },
          { label: "Admin", href: "/admin", icon: ShieldCheck },
        ]
      : [])].filter(
    (place) => !text || matches(place, text),
  );

  return (
    <>
      <Button
        variant="outline"
        onClick={() => changeOpen(true)}
        aria-label="Search the law"
        aria-keyshortcuts="Meta+K Control+K /"
        className="ml-auto h-9 justify-start gap-2 px-2.5 font-normal text-muted-foreground sm:w-full sm:max-w-xs"
      >
        <Search data-icon="inline-start" />
        <span className="hidden flex-1 text-left sm:inline">Search the law…</span>
        <KbdGroup className="hidden sm:inline-flex">
          <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={changeOpen}
        onOpenChangeComplete={(value) => {
          if (value || !isNewDraftNext.current) return;
          isNewDraftNext.current = false;
          openNewDraft();
        }}
        title="Search the law"
        description="Find a document by its title, case number or words, or go to a page."
        className="sm:max-w-xl"
      >
        <Command shouldFilter={false} loop>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Titles, case numbers like [2026] FCR 12, or words…"
            aria-label="Search the law"
          />
          <CommandList className="max-h-[min(60svh,28rem)]">
            {text && (
              <CommandGroup>
                <CommandItem value={`search:${text}`} onSelect={() => search(text)}>
                  <Search />
                  <span className="min-w-0 flex-1 truncate">
                    Search for <span className="font-medium text-foreground">&ldquo;{text}&rdquo;</span>
                  </span>
                  {isLoading ? <Spinner /> : <CommandShortcut>Enter</CommandShortcut>}
                </CommandItem>
              </CommandGroup>
            )}
            {suggestions.length > 0 && (
              <CommandGroup heading="Documents">
                {suggestions.map((item) => {
                  const Icon = ICONS[item.collection] ?? FileText;
                  return (
                    <CommandItem key={item.threadId} value={`doc:${item.threadId}`} onSelect={() => pick(item.href)} className="items-start">
                      <span
                        data-collection={item.collection}
                        className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[color-mix(in_oklch,var(--tone)_14%,transparent)] text-(color:--tone)"
                      >
                        <Icon />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium">{item.title}</span>
                        <span className="truncate text-xs text-muted-foreground">{item.excerpt ?? item.detail}</span>
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
            {!text && recent.length > 0 && (
              <CommandGroup heading="Recent searches">
                {recent.map((item) => (
                  <CommandItem key={item} value={`recent:${item}`} onSelect={() => search(item)}>
                    <Clock />
                    <span className="min-w-0 flex-1 truncate">{item}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Forget "${item}"`}
                      className="text-muted-foreground"
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        forget(item);
                      }}
                    >
                      <X />
                    </Button>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {places.length > 0 && (
              <>
                {(text || recent.length > 0) && <CommandSeparator />}
                <CommandGroup heading="Go to">
                  {places.map((place) => (
                    <CommandItem key={place.href} value={`go:${place.href}`} onSelect={() => go(place.href)}>
                      <span data-collection={place.collection} className={place.collection ? "text-(color:--tone)" : undefined}>
                        <place.icon />
                      </span>
                      <span className="flex-1">{place.label}</span>
                      <ArrowRight className="opacity-0 group-data-selected/command-item:opacity-60" />
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
          <div className="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <KbdGroup>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
              </KbdGroup>
              to move
            </span>
            <span className="flex items-center gap-1">
              <Kbd>Enter</Kbd> to open
            </span>
            <span className="ml-auto flex items-center gap-1">
              <Kbd>Esc</Kbd> to close
            </span>
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}

"use client";

import { Building2, ChevronRight, FileText, Gavel, Landmark, type LucideIcon, Plus, Scale, Search, Star, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ComponentProps, useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { Loading, ResultItem, SearchNote, StepHeader } from "@/components/command-steps";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  createDraft,
  findCases,
  loadDraftMenu,
  loadMenuCase,
  type MenuCase,
  type MenuTemplate,
  startFromTemplate,
} from "@/drafting/actions";
import { fitsForum, isLawGroup, MENU_GROUPS, type MenuGroup, needsCase } from "@/drafting/menu";
import { setFavoriteTemplate, setFilingName } from "@/reader/actions";
import { cn } from "@/lib/utils";

type Request = { caseThreadId?: number; respondTo?: number };

const OPEN_EVENT = "webcite:new-draft";

/** Opens the header's New draft menu, with a Case already chosen when given one. */
export function openNewDraft(request: Request = {}) {
  window.dispatchEvent(new CustomEvent<Request>(OPEN_EVENT, { detail: request }));
}

/** A button anywhere on the page that opens the New draft menu. */
export function NewDraftButton({ caseThreadId, respondTo, ...props }: ComponentProps<typeof Button> & Request) {
  return <Button {...props} onClick={() => openNewDraft({ caseThreadId, respondTo })} />;
}

const GROUP_ICONS: Record<MenuGroup, LucideIcon> = { case: Scale, filing: FileText, court: Gavel, legislation: Landmark, town: Building2 };

type Step =
  | { name: "templates" }
  | { name: "case"; template: MenuTemplate }
  | { name: "filing-name"; template: MenuTemplate; chosen: MenuCase | null };

const threadOnPage = (pathname: string) => Number(/^\/threads\/(\d+)/.exec(pathname)?.[1]) || null;

// A response or objection is the usual answer to a filing, so they come first.
const answersFirst = (template: MenuTemplate) => (["response", "objection"].includes(template.kind) ? 0 : 1);

/**
 * The header's + button. Its menu lists the templates by what they start. A
 * filing in an existing Case asks which Case first, so its caption and parties
 * fill in; opened from a Case page, that Case is already chosen.
 */
export function NewDraftMenu() {
  const pathname = usePathname();
  // The page the menu was opened on: moving to another page, such as the new Draft, closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ name: "templates" });
  const [menu, setMenu] = useState<Awaited<ReturnType<typeof loadDraftMenu>> | null>(null);
  const [preset, setPreset] = useState<MenuCase | "loading" | null>(null);
  const [pageCase, setPageCase] = useState<MenuCase | null>(null);
  const [isStarting, startStarting] = useTransition();
  const opened = useRef(0);
  const isOpen = openOn === pathname;

  const show = (request: Request) => {
    const request_ = ++opened.current;
    setOpenOn(pathname);
    setStep({ name: "templates" });
    setPreset(request.caseThreadId ? "loading" : null);
    void loadDraftMenu().then((loaded) => request_ === opened.current && setMenu(loaded));
    if (request.caseThreadId) {
      void loadMenuCase(request.caseThreadId, request.respondTo ?? null).then(
        (found) => request_ === opened.current && setPreset(found),
      );
    }
    const onPage = threadOnPage(pathname);
    setPageCase(null);
    if (onPage) void loadMenuCase(onPage).then((found) => request_ === opened.current && setPageCase(found));
  };

  const onOpenEvent = useEffectEvent((event: Event) => show((event as CustomEvent<Request>).detail ?? {}));
  useEffect(() => {
    const onOpen = (event: Event) => onOpenEvent(event);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const start = (template: MenuTemplate, chosen: MenuCase | null) => {
    if (!isLawGroup(template.group) && menu && !menu.hasFilingName) {
      setStep({ name: "filing-name", template, chosen });
      return;
    }
    startStarting(() => startFromTemplate(template.id, chosen?.threadId ?? null, chosen?.respondingTo?.postId ?? null));
  };

  /** Marks a template as a favorite at once, and puts it back if saving fails. */
  const favorite = (template: MenuTemplate, isFavorite: boolean) => {
    const mark = (value: boolean) =>
      setMenu((current) => {
        if (!current) return current;
        const last = Math.max(-1, ...current.templates.map((item) => item.favoriteOrder ?? -1));
        const order = value ? (template.favoriteOrder ?? last + 1) : null;
        return { ...current, templates: current.templates.map((item) => (item.id === template.id ? { ...item, favoriteOrder: order } : item)) };
      });
    mark(isFavorite);
    void setFavoriteTemplate(template.id, isFavorite)
      .then((saved) => saved !== isFavorite && mark(saved))
      .catch(() => mark(!isFavorite));
  };

  const choose = (template: MenuTemplate) => {
    const chosen = preset === "loading" ? null : preset;
    if (needsCase(template.group) && !chosen) setStep({ name: "case", template });
    else start(template, chosen);
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open, details) => {
        if (open) return show({});
        if (details.reason === "escape-key" && step.name !== "templates") {
          details.cancel();
          setStep({ name: "templates" });
          return;
        }
        setOpenOn(null);
      }}
    >
      <Hint label="New draft" side="bottom">
        <PopoverTrigger render={<Button size="icon-lg" aria-label="New draft" className="shrink-0" />}>
          <Plus className="size-5" />
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="end" className="w-[min(26rem,calc(100vw-1.5rem))] gap-0 p-0" aria-label="New draft">
        {step.name === "templates" && (
          <TemplateStep
            menu={menu}
            preset={preset}
            isStarting={isStarting}
            onChoose={choose}
            onFavorite={favorite}
            onClearCase={() => setPreset(null)}
            onBlank={() => startStarting(() => createDraft())}
          />
        )}
        {step.name === "case" && (
          <CaseStep
            template={step.template}
            pageCase={pageCase}
            isStarting={isStarting}
            onBack={() => setStep({ name: "templates" })}
            onChoose={(chosen) => start(step.template, chosen)}
          />
        )}
        {step.name === "filing-name" && (
          <FilingNameStep
            isStarting={isStarting}
            onBack={() => setStep(needsCase(step.template.group) && !preset ? { name: "case", template: step.template } : { name: "templates" })}
            onDone={async (name) => {
              if (name) await setFilingName(name);
              setMenu((current) => current && { ...current, hasFilingName: Boolean(name) || current.hasFilingName });
              startStarting(() => startFromTemplate(step.template.id, step.chosen?.threadId ?? null, step.chosen?.respondingTo?.postId ?? null));
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function TemplateStep({
  menu,
  preset,
  isStarting,
  onChoose,
  onFavorite,
  onClearCase,
  onBlank,
}: {
  menu: Awaited<ReturnType<typeof loadDraftMenu>> | null;
  preset: MenuCase | "loading" | null;
  isStarting: boolean;
  onChoose: (template: MenuTemplate) => void;
  onFavorite: (template: MenuTemplate, isFavorite: boolean) => void;
  onClearCase: () => void;
  onBlank: () => void;
}) {
  const [selected, setSelected] = useState("");
  if (!menu || preset === "loading") return <Loading label="Loading templates…" />;
  const groups: MenuGroup[] = preset ? ["filing", "court", "case"] : ["case", "filing", "court", "legislation", "town"];
  const fits = (template: MenuTemplate) => groups.includes(template.group) && (!preset || fitsForum(template.forumIds, preset.nodeId));
  const favorites = menu.templates
    .filter((template) => template.favoriteOrder !== null && fits(template))
    .sort((a, b) => (a.favoriteOrder ?? 0) - (b.favoriteOrder ?? 0));
  const item = (template: MenuTemplate) => (
    <TemplateItem key={template.id} template={template} preset={preset} isStarting={isStarting} onChoose={onChoose} onFavorite={onFavorite} />
  );
  return (
    <Command
      loop
      value={selected}
      onValueChange={setSelected}
      onKeyDown={(event) => {
        // Ctrl+S or ⌘S marks the highlighted template as a favorite, or unmarks it.
        if (event.key.toLowerCase() !== "s" || !(event.ctrlKey || event.metaKey)) return;
        const template = menu.templates.find((candidate) => templateValue(candidate) === selected);
        if (!template) return;
        event.preventDefault();
        onFavorite(template, template.favoriteOrder === null);
      }}
    >
      {preset && (
        <div className="flex items-start gap-2 border-b px-3 py-2.5 text-sm">
          <Scale className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium" title={preset.title}>
              {preset.title}
            </p>
            <p className="text-xs text-muted-foreground">
              {preset.respondingTo
                ? `Responding to ${preset.respondingTo.label} by ${preset.respondingTo.author} (post #${preset.respondingTo.postNumber})`
                : "The court, case and parties fill in for you."}
            </p>
          </div>
          <Hint label="Not for this case">
            <Button variant="ghost" size="icon-xs" aria-label="Not for this case" onClick={onClearCase}>
              <X />
            </Button>
          </Hint>
        </div>
      )}
      <CommandInput placeholder="Find a template…" aria-label="Find a template" autoFocus />
      <CommandList className="max-h-[min(60svh,26rem)]">
        <CommandEmpty>No templates match.</CommandEmpty>
        {favorites.length > 0 && <CommandGroup heading="Favorites">{favorites.map(item)}</CommandGroup>}
        {groups.map((group) => {
          // Favorites are listed once, at the top.
          const templates = menu.templates
            .filter((template) => template.group === group && template.favoriteOrder === null && fits(template))
            .sort((a, b) => (preset?.respondingTo ? answersFirst(a) - answersFirst(b) : 0));
          if (templates.length === 0) return null;
          return (
            <CommandGroup key={group} heading={preset && group === "case" ? "Complaints" : MENU_GROUPS[group]}>
              {templates.map(item)}
            </CommandGroup>
          );
        })}
        <CommandSeparator />
        <CommandGroup>
          <CommandItem value="Blank draft" keywords={["empty", "new"]} disabled={isStarting} onSelect={onBlank}>
            <Plus className="text-muted-foreground" />
            <span className="flex-1">Blank draft</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
      {isStarting && <Loading label="Starting your draft…" />}
    </Command>
  );
}

const templateValue = (template: MenuTemplate) => `${template.name} #${template.id}`;

function TemplateItem({
  template,
  preset,
  isStarting,
  onChoose,
  onFavorite,
}: {
  template: MenuTemplate;
  preset: MenuCase | null;
  isStarting: boolean;
  onChoose: (template: MenuTemplate) => void;
  onFavorite: (template: MenuTemplate, isFavorite: boolean) => void;
}) {
  const Icon = GROUP_ICONS[template.group];
  const isFavorite = template.favoriteOrder !== null;
  // The star sits inside the menu item, so it keeps its clicks from choosing the template.
  const keep = (event: React.SyntheticEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <CommandItem
      value={templateValue(template)}
      keywords={[MENU_GROUPS[template.group], template.description, ...(isFavorite ? ["favorite"] : [])]}
      disabled={isStarting}
      onSelect={() => onChoose(template)}
      title={template.description || undefined}
    >
      <Icon className="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{template.name}</span>
      {needsCase(template.group) && !preset && (
        <span className="flex items-center text-xs text-muted-foreground">
          Pick a case <ChevronRight className="size-3.5" />
        </span>
      )}
      <button
        type="button"
        tabIndex={-1}
        aria-pressed={isFavorite}
        aria-label={isFavorite ? `Remove ${template.name} from favorites` : `Add ${template.name} to favorites`}
        aria-keyshortcuts="Control+S Meta+S"
        title={isFavorite ? "Remove from favorites (Ctrl+S)" : "Add to favorites (Ctrl+S)"}
        className={cn(
          "-my-1 rounded-sm p-1 text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100",
          !isFavorite && "opacity-0 group-hover/command-item:opacity-100 group-data-selected/command-item:opacity-100",
        )}
        onPointerDown={keep}
        onClick={(event) => {
          keep(event);
          onFavorite(template, !isFavorite);
        }}
      >
        <Star className={cn("size-3.5", isFavorite && "fill-current text-amber-500")} aria-hidden />
      </button>
    </CommandItem>
  );
}

function CaseStep({
  template,
  pageCase,
  isStarting,
  onBack,
  onChoose,
}: {
  template: MenuTemplate;
  pageCase: MenuCase | null;
  isStarting: boolean;
  onBack: () => void;
  onChoose: (chosen: MenuCase | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; cases: MenuCase[] }>({ query: "", cases: [] });
  const [isSearching, startSearching] = useTransition();
  const latest = useRef(0);
  const text = query.trim();

  useEffect(() => {
    const request = ++latest.current;
    if (text.length < 2) return;
    const timer = setTimeout(() => {
      startSearching(async () => {
        const cases = await findCases(text).catch(() => []);
        if (request === latest.current) setFound({ query: text, cases });
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [text]);

  const fits = (item: MenuCase) => fitsForum(template.forumIds, item.nodeId);
  const cases = (text.length >= 2 && found.query ? found.cases : []).filter(fits);
  const suggested = !text && pageCase && fits(pageCase) ? pageCase : null;

  const caseItem = (item: MenuCase) => (
    <ResultItem
      key={item.threadId}
      value={`case:${item.threadId}`}
      icon={Scale}
      title={item.title}
      detail={item.detail ?? undefined}
      disabled={isStarting}
      onSelect={() => onChoose(item)}
    />
  );

  return (
    <>
      <StepHeader title={`${template.name}: which case?`} onBack={onBack} />
      <Command shouldFilter={false} loop>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !query) onBack();
          }}
          placeholder="Case title or number, like [2031] FCR 11"
          aria-label="Find a case"
          autoFocus
        />
        <CommandList className="max-h-[min(60svh,24rem)]">
          {suggested && <CommandGroup heading="This page">{caseItem(suggested)}</CommandGroup>}
          {text.length >= 2 && (
            <CommandGroup heading="Cases">
              {cases.map(caseItem)}
              {cases.length === 0 && <SearchNote isSearching={isSearching} empty="No Cases match." />}
            </CommandGroup>
          )}
          {!text && !suggested && (
            <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
              <Search className="size-4" aria-hidden /> Type to find the case. Its caption and parties fill in.
            </p>
          )}
          <CommandSeparator />
          <CommandGroup>
            <CommandItem value="no-case" disabled={isStarting} onSelect={() => onChoose(null)}>
              <FileText className="text-muted-foreground" />
              <span className="flex-1">No case, I&apos;ll fill in the caption</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
        {isStarting && <Loading label="Starting your draft…" />}
      </Command>
    </>
  );
}

function FilingNameStep({
  isStarting,
  onBack,
  onDone,
}: {
  isStarting: boolean;
  onBack: () => void;
  onDone: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [isSaving, startSaving] = useTransition();
  const busy = isSaving || isStarting;
  return (
    <>
      <StepHeader title="Your name for filings" onBack={onBack} />
      <form
        className="flex flex-col gap-3 p-3"
        onSubmit={(event) => {
          event.preventDefault();
          startSaving(() => onDone(name.trim()));
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="menu-filing-name">Name for filings</Label>
          <Input
            id="menu-filing-name"
            value={name}
            maxLength={100}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Your in-game name. Templates fill it in, and you can change it in Settings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            {busy && <Spinner data-icon="inline-start" />}
            Save and continue
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => startSaving(() => onDone(""))}>
            Skip
          </Button>
        </div>
      </form>
    </>
  );
}

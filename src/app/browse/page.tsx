import { Archive, Building2, Landmark, Library, type LucideIcon, Scale, ScrollText, Search } from "lucide-react";
import type { Metadata } from "next";
import { ChoiceToggle } from "@/components/choice-toggle";
import { PageHeader } from "@/components/page";
import Link from "next/link";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import {
  ActiveFilters,
  type ActiveFilter,
  Facet,
  filterHref,
  Pager,
  type Query,
  queryValue,
  YearChart,
} from "@/components/filter-row";
import { FilterSheet } from "@/components/filter-sheet";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  BROWSE_PAGE_SIZE,
  BROWSE_SORTS,
  type BrowseFilters,
  type BrowseRow,
  type BrowseSort,
  browseDocuments,
  browseFacets,
  type Collection,
  COLLECTION_KEYS,
  COLLECTIONS,
  collectionOf,
  FACETS_OF,
  type FacetCounts,
  FORUM_LABELS,
  isCollection,
  nodesOf,
} from "@/content/browse";
import { CASE_TYPES, type CaseType } from "@/content/cases";
import { COURTS, formatDate } from "@/content/describe";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { isTownKey, TOWN_KEYS, TOWNS, townOf } from "@/content/towns";
import type { Court } from "@/content/search";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Browse" };

type Shown = Collection | "all";

const ICONS: Record<Shown, LucideIcon> = {
  all: Library,
  legislation: Landmark,
  court: Scale,
  executive_order: ScrollText,
  archive: Archive,
  town: Building2,
};

const INTROS: Record<Shown, string> = {
  all: "Every Act, Case and Executive Order WebCite reads from the forum, newest first.",
  legislation: "Acts of Congress, constitutional law, budgets and resolutions, with their current status.",
  court: "Cases from the Supreme, Federal and District Courts, with how they were decided.",
  executive_order: "Executive Orders in force and archived.",
  archive: "Older legislation kept in the Congress Archive.",
  town: "Each town's Acts of Council, with its charter or constitution, bylaws and bill format.",
};

const COURT_OPTIONS: Court[] = ["Supreme Court", "Federal Court", "District Court"];
const CASE_TYPE_OPTIONS = (Object.entries(CASE_TYPES) as [CaseType, string][]).filter(([type]) => type !== "unknown");
const OUTCOME_OPTIONS = Object.entries(OUTCOMES) as [Outcome, string][];
const APPEALED: Record<string, string> = { yes: "Appealed", no: "Not appealed" };
/** Statuses for documents no longer in force, shown quieter. */
const SPENT = /^(repealed|rescinded|redundant|expired|archived)/i;

/** Old links named a kind of forum rather than a collection. */
function readCollection(query: Query): { collection?: Collection; forum?: number } {
  const kind = queryValue(query, "kind");
  if (kind === "executive_order_archive") return { collection: "executive_order", forum: 2112 };
  return { collection: isCollection(kind) ? kind : undefined };
}

function readFilters(query: Query): BrowseFilters {
  const value = (key: string) => queryValue(query, key);
  const { collection, forum: legacyForum } = readCollection(query);
  const year = Number(value("year"));
  const forum = Number(value("forum")) || legacyForum;
  const sort = value("sort");
  const isCourt = collection === "court";
  const town = value("town");
  return {
    collection,
    title: value("q")?.trim().slice(0, 200) || undefined,
    year: Number.isInteger(year) && year > 1999 && year < 2100 ? year : undefined,
    sort: sort && sort in BROWSE_SORTS ? (sort as BrowseSort) : undefined,
    page: Math.max(1, Number(value("page")) || 1),
    forum: collection && forum && nodesOf(collection).includes(forum) ? forum : undefined,
    town: collection === "town" && isTownKey(town) ? town : undefined,
    status: !isCourt && collection ? value("status")?.slice(0, 100) || undefined : undefined,
    court: isCourt ? COURT_OPTIONS.find((court) => court === value("court")) : undefined,
    caseType: isCourt ? CASE_TYPE_OPTIONS.find(([type]) => type === value("case"))?.[0] : undefined,
    outcome: isCourt ? OUTCOME_OPTIONS.find(([outcome]) => outcome === value("outcome"))?.[0] : undefined,
    appealed: isCourt ? ({ yes: true, no: false } as Record<string, boolean | undefined>)[value("appealed") ?? ""] : undefined,
  };
}

/** The query as the page understands it, so links never carry values it ignored. */
function cleanQuery(filters: BrowseFilters): Query {
  const appealed = filters.appealed === undefined ? undefined : filters.appealed ? "yes" : "no";
  const entries: [string, string | undefined][] = [
    ["kind", filters.collection],
    ["q", filters.title],
    ["year", filters.year?.toString()],
    ["sort", filters.sort],
    ["forum", filters.forum?.toString()],
    ["town", filters.town],
    ["status", filters.status],
    ["court", filters.court],
    ["case", filters.caseType],
    ["outcome", filters.outcome],
    ["appealed", appealed],
  ];
  return Object.fromEntries(entries.filter(([, value]) => value !== undefined));
}

function activeFilters(filters: BrowseFilters, query: Query): ActiveFilter[] {
  const remove = (key: string) => filterHref("/browse", query, { [key]: undefined });
  const chips: (ActiveFilter | null)[] = [
    filters.title ? { label: `Title: "${filters.title}"`, href: remove("q") } : null,
    filters.forum ? { label: FORUM_LABELS[filters.forum] ?? `Forum ${filters.forum}`, href: remove("forum") } : null,
    filters.town ? { label: TOWNS[filters.town].name, href: remove("town") } : null,
    filters.status ? { label: filters.status, href: remove("status") } : null,
    filters.court ? { label: filters.court, href: remove("court") } : null,
    filters.caseType ? { label: CASE_TYPES[filters.caseType], href: remove("case") } : null,
    filters.outcome ? { label: OUTCOMES[filters.outcome], href: remove("outcome") } : null,
    filters.appealed !== undefined ? { label: APPEALED[filters.appealed ? "yes" : "no"], href: remove("appealed") } : null,
    filters.year ? { label: String(filters.year), href: remove("year") } : null,
  ];
  return chips.filter((chip) => chip !== null);
}

const options = (counts: Map<string, number> | undefined, labels: [string, string][]) =>
  labels.map(([value, label]) => ({ value, label, count: counts?.get(value) ?? 0 }));

/** Choices in order of how many documents they hold. */
const byCount = (counts: Map<string, number> | undefined, label: (value: string) => string = (value) => value) =>
  [...(counts ?? [])].toSorted((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, label: label(value), count }));

function FilterPanel({ shown, facets, query }: { shown: Shown; facets: FacetCounts; query: Query }) {
  const facet = (title: string, name: string, list: { value: string; label: string; count: number }[]) => (
    <Facet title={title} name={name} options={list} path="/browse" query={query} />
  );
  return (
    <>
      {FACETS_OF[shown].map((key) => {
        switch (key) {
          case "forum":
            return <div key={key}>{facet(shown === "executive_order" ? "In force" : "Forum", "forum", byCount(facets.forum, (node) => FORUM_LABELS[Number(node)] ?? node))}</div>;
          case "town":
            return <div key={key}>{facet("Town", "town", options(facets.town, TOWN_KEYS.map((town) => [town, TOWNS[town].name])))}</div>;
          case "status":
            return <div key={key}>{facet("Status", "status", byCount(facets.status))}</div>;
          case "court":
            return <div key={key}>{facet("Court", "court", options(facets.court, COURT_OPTIONS.map((court) => [court, court])))}</div>;
          case "caseType":
            return <div key={key}>{facet("Case type", "case", options(facets.caseType, CASE_TYPE_OPTIONS))}</div>;
          case "outcome":
            return <div key={key}>{facet("Outcome", "outcome", byCount(facets.outcome, (value) => OUTCOMES[value as Outcome] ?? value))}</div>;
          case "appealed":
            return <div key={key}>{facet("Appeals", "appealed", options(facets.appealed, Object.entries(APPEALED)))}</div>;
          case "year":
            return facets.year ? <YearChart key={key} counts={facets.year} path="/browse" query={query} /> : null;
          default:
            return null;
        }
      })}
    </>
  );
}

function CollectionTabs({ shown, counts, query }: { shown: Shown; counts: Map<string, number> | undefined; query: Query }) {
  const total = [...(counts?.values() ?? [])].reduce((sum, count) => sum + count, 0);
  // Switching keeps the title search and year, which every collection has.
  const keep = { q: queryValue(query, "q"), year: queryValue(query, "year") };
  const href = (key: Shown) => filterHref("/browse", {}, { ...keep, kind: key === "all" ? undefined : key });
  return (
    <nav aria-label="Collections" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-6 sm:overflow-visible sm:px-0 sm:pb-0">
      {(["all", ...COLLECTION_KEYS] as Shown[]).map((key) => {
        const Icon = ICONS[key];
        const current = key === shown;
        const count = key === "all" ? total : (counts?.get(key) ?? 0);
        return (
          <Link
            key={key}
            href={href(key)}
            data-collection={key}
            aria-current={current ? "page" : undefined}
            className={cn(
              "group/tab relative flex min-w-36 shrink-0 snap-start flex-col gap-3 overflow-hidden rounded-xl border bg-card p-3 transition-all hover:border-(color:--tone)/60 hover:shadow-sm",
              current && "border-(color:--tone) shadow-sm ring-1 ring-(color:--tone)",
            )}
          >
            <span className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-lg transition-colors",
                  current
                    ? "bg-(color:--tone) text-(color:--tone-foreground)"
                    : "bg-[color-mix(in_oklch,var(--tone)_14%,transparent)] text-(color:--tone)",
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="text-xl font-semibold tabular-nums">{count.toLocaleString("en-US")}</span>
            </span>
            <span className={cn("text-sm text-muted-foreground", current && "font-medium text-foreground")}>
              {key === "all" ? "Everything" : COLLECTIONS[key].label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function rowDetails(row: BrowseRow, shown: Shown, collection: Collection | null): string[] {
  const details: string[] = [];
  if (shown === "all" && collection) details.push(COLLECTIONS[collection].label);
  if (collection === "court") {
    details.push(COURTS[row.nodeId] ?? "Court");
    if (row.caseType && row.caseType !== "unknown") details.push(CASE_TYPES[row.caseType]);
  } else if (collection === "legislation" || collection === "executive_order") {
    const forum = FORUM_LABELS[row.nodeId];
    if (forum && forum !== "In force") details.push(forum);
  } else if (collection === "town") {
    const town = townOf(row);
    if (town) details.push(TOWNS[town].name);
  }
  if (row.citedBy !== null) details.push(row.citedBy === 1 ? "Cited by 1 document" : `Cited by ${row.citedBy.toLocaleString("en-US")} documents`);
  return details;
}

function RowBadge({ row, collection }: { row: BrowseRow; collection: Collection | null }) {
  if (collection === "court") {
    if (!row.outcome) return null;
    const pending = row.outcome === "pending";
    return (
      <Badge variant={pending ? "outline" : "secondary"} className={cn(pending && "text-muted-foreground")}>
        {OUTCOMES[row.outcome]}
      </Badge>
    );
  }
  if (!row.status) return null;
  const spent = SPENT.test(row.status);
  return (
    <Badge variant={spent ? "outline" : "secondary"} className={cn(spent && "text-muted-foreground")}>
      {row.status}
    </Badge>
  );
}

function Row({ row, shown }: { row: BrowseRow; shown: Shown }) {
  const collection = collectionOf(row);
  const Icon = ICONS[collection ?? "all"];
  const details = rowDetails(row, shown, collection);
  return (
    <li data-collection={collection ?? "all"} className="relative flex items-start gap-3 px-3 py-3 transition-colors hover:bg-muted/50 sm:px-4">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklch,var(--tone)_14%,transparent)] text-(color:--tone)">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={`/threads/${row.threadId}`}
          className="font-serif leading-snug font-semibold text-pretty underline-offset-4 after:absolute after:inset-0 hover:underline"
        >
          {row.title}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <RowBadge row={row} collection={collection} />
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
          <time dateTime={row.postedAt.toISOString()} className="tabular-nums sm:hidden">
            {formatDate(row.postedAt)}
          </time>
        </div>
      </div>
      <time dateTime={row.postedAt.toISOString()} className="hidden shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums sm:block">
        {formatDate(row.postedAt)}
      </time>
    </li>
  );
}

/** Rows under a heading for each year, when the list is in date order. */
function Results({ rows, shown, byYear }: { rows: BrowseRow[]; shown: Shown; byYear: boolean }) {
  const list = (items: BrowseRow[]) => (
    <Card render={<ul />} className="gap-0 divide-y py-0 text-base">
      {items.map((row) => (
        <Row key={row.threadId} row={row} shown={shown} />
      ))}
    </Card>
  );
  if (!byYear) return list(rows);
  const years = new Map<number, BrowseRow[]>();
  for (const row of rows) {
    const year = row.postedAt.getUTCFullYear();
    years.set(year, [...(years.get(year) ?? []), row]);
  }
  return (
    <div className="flex flex-col gap-6">
      {[...years].map(([year, items]) => (
        <section key={year} aria-labelledby={`year-${year}`} className="flex flex-col gap-2">
          <h2 id={`year-${year}`} className="flex items-baseline gap-2 px-1 font-serif text-lg font-semibold tabular-nums">
            {year}
            <span className="font-sans text-xs font-normal text-muted-foreground">
              {items.length === 1 ? "1 document" : `${items.length} documents`}
            </span>
          </h2>
          {list(items)}
        </section>
      ))}
    </div>
  );
}

export default async function BrowsePage({ searchParams }: PageProps<"/browse">) {
  await connection();
  await requireReader();
  const filters = readFilters(await searchParams);
  const query = cleanQuery(filters);
  const shown: Shown = filters.collection ?? "all";

  const db = getDb();
  const [result, facets] = await Promise.all([
    browseDocuments(db, filters),
    browseFacets(db, filters, ["collection", ...FACETS_OF[shown]]),
  ]);
  const sort = filters.sort ?? "newest";
  const page = filters.page ?? 1;
  const lastPage = Math.max(1, Math.ceil(result.total / BROWSE_PAGE_SIZE));
  const chips = activeFilters(filters, query);
  const clearHref = filterHref("/browse", {}, { kind: filters.collection });
  const label = shown === "all" ? "everything" : COLLECTIONS[shown].label.toLowerCase();
  const panel = <FilterPanel shown={shown} facets={facets} query={query} />;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6" data-collection={shown}>
      <PageHeader title="Browse" description={INTROS[shown]} />

      <CollectionTabs shown={shown} counts={facets.collection} query={query} />

      <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-(--sticky-top) flex max-h-[calc(100svh_-_var(--sticky-top)_-_1rem)] flex-col gap-6 overflow-y-auto pb-4">{panel}</div>
        </aside>

        <section aria-label="Documents" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <form action="/browse" role="search" className="relative min-w-0 flex-1 basis-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                name="q"
                type="search"
                defaultValue={filters.title ?? ""}
                placeholder={`Search titles in ${label}`}
                aria-label="Title contains"
                className="pl-8"
              />
              {Object.entries(query).map(([key, value]) =>
                key !== "q" && typeof value === "string" ? <input key={key} type="hidden" name={key} value={value} /> : null,
              )}
            </form>
            <FilterSheet active={chips.filter((chip) => !chip.label.startsWith("Title:")).length}>{panel}</FilterSheet>
            <ChoiceToggle
              label="Sort"
              value={sort}
              options={(Object.entries(BROWSE_SORTS) as [BrowseSort, string][]).map(([key, text]) => ({
                value: key,
                label: text,
                href: filterHref("/browse", query, { sort: key === "newest" ? undefined : key }),
              }))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm text-muted-foreground">
              {result.total === 1 ? "1 document" : `${result.total.toLocaleString("en-US")} documents`}
              {lastPage > 1 && ` · page ${page} of ${lastPage}`}
            </p>
            <ActiveFilters filters={chips} clearHref={clearHref} />
          </div>

          {result.rows.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>Nothing matches</EmptyTitle>
                <EmptyDescription>
                  Try fewer filters, or{" "}
                  <Link href={clearHref} className="underline underline-offset-4">
                    clear them all
                  </Link>
                  .
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Results rows={result.rows} shown={shown} byYear={sort === "newest" || sort === "oldest"} />
          )}
          <Pager path="/browse" query={query} page={page} lastPage={lastPage} />
        </section>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RemovedNotice } from "@/components/content/removed-notice";
import { CitedByList } from "@/components/document/cited-by";
import { ActiveFilters, type ActiveFilter, Facet, type FacetOption, filterHref, Pager, type Query, queryValue } from "@/components/filter-row";
import { FilterSheet } from "@/components/filter-sheet";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import {
  CITATOR_PAGE_SIZE,
  type CitatorFilters,
  type CitingDocument,
  citatorOptions,
  filterCiting,
  loadCitingDocuments,
} from "@/content/citator";
import { loadThread } from "@/content/documents";

export const metadata: Metadata = { title: "Cited by · Webcite" };

function readFilters(query: Query, options: ReturnType<typeof citatorOptions>): CitatorFilters {
  const kind = queryValue(query, "kind");
  const court = queryValue(query, "court");
  const outcome = queryValue(query, "outcome");
  const year = Number(queryValue(query, "year"));
  return {
    kind: kind === "cases" || kind === "legislation" ? kind : undefined,
    court: options.courts.find((option) => option === court),
    outcome: options.outcomes.find((option) => option === outcome),
    year: options.years.includes(year) ? year : undefined,
    decisionsOnly: queryValue(query, "decisions") === "1",
  };
}

type Options = ReturnType<typeof citatorOptions>;

/** How many citing documents each choice leaves, given the other filters. */
function counted(all: CitingDocument[], filters: CitatorFilters, key: keyof CitatorFilters, choices: [string, string, CitatorFilters[keyof CitatorFilters]][]): FacetOption[] {
  return choices.map(([value, label, setting]) => ({
    value,
    label,
    count: filterCiting(all, { ...filters, [key]: setting }).length,
  }));
}

function FilterPanel({ all, filters, options, path, query }: { all: CitingDocument[]; filters: CitatorFilters; options: Options; path: string; query: Query }) {
  const facet = (title: string, name: string, key: keyof CitatorFilters, choices: [string, string, CitatorFilters[keyof CitatorFilters]][]) => (
    <Facet title={title} name={name} options={counted(all, filters, key, choices)} path={path} query={query} />
  );
  return (
    <>
      {options.hasCases && options.hasLegislation &&
        facet("Type", "kind", "kind", [
          ["cases", "Cases", "cases"],
          ["legislation", "Legislation", "legislation"],
        ])}
      {options.courts.length > 1 && facet("Court", "court", "court", options.courts.map((court) => [court, court, court]))}
      {options.outcomes.length > 1 &&
        facet("Outcome", "outcome", "outcome", options.outcomes.map((outcome: Outcome) => [outcome, OUTCOMES[outcome], outcome]))}
      {options.years.length > 1 && facet("Year cited", "year", "year", options.years.map((year) => [String(year), String(year), year]))}
      {options.hasDecisions && facet("Cited in", "decisions", "decisionsOnly", [["1", "Decisions only", true]])}
    </>
  );
}

function activeFilters(filters: CitatorFilters, path: string, query: Query): ActiveFilter[] {
  const remove = (key: string) => filterHref(path, query, { [key]: undefined });
  const chips: (ActiveFilter | null)[] = [
    filters.kind ? { label: filters.kind === "cases" ? "Cases" : "Legislation", href: remove("kind") } : null,
    filters.court ? { label: filters.court, href: remove("court") } : null,
    filters.outcome ? { label: OUTCOMES[filters.outcome], href: remove("outcome") } : null,
    filters.year ? { label: String(filters.year), href: remove("year") } : null,
    filters.decisionsOnly ? { label: "Decisions only", href: remove("decisions") } : null,
  ];
  return chips.filter((chip) => chip !== null);
}

export default async function CitedByPage({ params, searchParams }: PageProps<"/threads/[threadId]/cited-by">) {
  const { threadId: raw } = await params;
  const threadId = Number(raw);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) notFound();

  const result = await loadThread(threadId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;
  const all = await loadCitingDocuments(threadId, result.thread.title);
  const query = await searchParams;
  const options = citatorOptions(all);
  const filters = readFilters(query, options);
  const documents = filterCiting(all, filters);
  const lastPage = Math.max(1, Math.ceil(documents.length / CITATOR_PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(queryValue(query, "page")) || 1), lastPage);
  const path = `/threads/${threadId}/cited-by`;
  const isFiltered = Object.values(filters).some(Boolean);
  const summary = [isFiltered && `${documents.length} of ${all.length} match`, lastPage > 1 && `page ${page} of ${lastPage}`].filter(Boolean);

  const chips = activeFilters(filters, path, query);
  const hasFilters = all.length > 0;
  const panel = <FilterPanel all={all} filters={filters} options={options} path={path} query={query} />;

  return (
    <main className="mx-auto grid max-w-5xl gap-x-8 gap-y-4 px-4 py-6 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-2 lg:col-span-2">
        <Link href={`/threads/${threadId}`} className="text-sm text-muted-foreground hover:underline">
          ← {result.thread.title}
        </Link>
        <h1 className="font-heading text-2xl font-semibold">
          Cited by {all.length === 1 ? "1 document" : `${all.length} documents`}
        </h1>
      </div>
      {hasFilters && (
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-(--sticky-top) flex flex-col gap-6">{panel}</div>
        </aside>
      )}
      <div className={hasFilters ? "flex min-w-0 flex-col gap-4" : "flex min-w-0 flex-col gap-4 lg:col-span-2"}>
        {hasFilters && (
          <div className="flex flex-wrap items-center gap-2">
            <FilterSheet active={chips.length}>{panel}</FilterSheet>
            <ActiveFilters filters={chips} clearHref={path} />
          </div>
        )}
        {summary.length > 0 && (
          <p className="text-sm text-muted-foreground first-letter:uppercase" aria-live="polite">
            {summary.join(" · ")}
          </p>
        )}
        <CitedByList
          documents={documents.slice((page - 1) * CITATOR_PAGE_SIZE, page * CITATOR_PAGE_SIZE)}
          emptyText={isFiltered ? "No citing documents match these filters." : undefined}
        />
        <Pager path={path} query={query} page={page} lastPage={lastPage} />
      </div>
    </main>
  );
}

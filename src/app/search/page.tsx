import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { loadReviewItems } from "@/content/review";
import { createQueryEmbedder } from "@/search/voyage";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActiveFilters, type ActiveFilter, Facet, type FacetOption, filterHref, Pager, type Query } from "@/components/filter-row";
import { FilterSheet } from "@/components/filter-sheet";
import { getDb } from "@/db/client";
import { CASE_TYPES, type CaseType } from "@/content/cases";
import { describeThread, formatDate, KIND_LABELS } from "@/content/describe";
import { FILING_TYPES, type FilingType, RESULTS } from "@/content/filings";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import {
  type Court,
  SEARCH_KINDS,
  type SearchFilters,
  type SearchHit,
  type SearchKind,
  searchDocuments,
} from "@/content/search";

export const metadata: Metadata = { title: "Search · Webcite" };

const KIND_OPTIONS: [SearchKind, string][] = [
  ...SEARCH_KINDS.map((kind): [SearchKind, string] => [kind, kind === "court" ? "Cases" : KIND_LABELS[kind]]),
  ["reference", "Constitution and court guides"],
];
const COURT_OPTIONS: Court[] = ["Supreme Court", "Federal Court", "District Court"];
const CASE_TYPE_OPTIONS = (Object.entries(CASE_TYPES) as [CaseType, string][]).filter(([type]) => type !== "unknown");
const OUTCOME_OPTIONS = (Object.entries(OUTCOMES) as [Outcome, string][]).filter(([outcome]) => outcome !== "decided");
const SEARCHABLE_FILINGS: FilingType[] = [
  "complaint",
  "answer",
  "plea",
  "motion",
  "objection",
  "response",
  "evidence",
  "opening",
  "testimony",
  "closing",
  "brief",
  "order",
  "verdict",
];
const FILING_OPTIONS = SEARCHABLE_FILINGS.map((type): [FilingType, string] => [type, FILING_TYPES[type]]);
const YEARS = Array.from({ length: 2026 - 2020 + 1 }, (_, index) => 2026 - index);
const MATCHED_IN: Record<SearchHit["matchedIn"], string> = {
  citation: "Case number",
  title: "Title",
  decision: "Decision",
  text: "Text",
  post: "Other post",
  meaning: "Related by meaning",
};

function readFilters(query: Query): SearchFilters {
  const value = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const kind = value("type");
  const court = value("court");
  const year = Number(value("year"));
  const decision = value("decision");
  return {
    query: (value("q") ?? "").slice(0, 200),
    kind: KIND_OPTIONS.some(([option]) => option === kind) ? (kind as SearchKind) : undefined,
    court: COURT_OPTIONS.includes(court as Court) ? (court as Court) : undefined,
    year: YEARS.includes(year) ? year : undefined,
    hasDecision: decision === "yes" ? true : decision === "no" ? false : undefined,
    allPosts: value("all") === "1",
    caseType: CASE_TYPE_OPTIONS.find(([type]) => type === value("case"))?.[0],
    filing: SEARCHABLE_FILINGS.find((type) => type === value("filing")),
    result: RESULTS.find((result) => result === value("result")),
    outcome: OUTCOME_OPTIONS.find(([outcome]) => outcome === value("outcome"))?.[0],
    page: Math.max(1, Number(value("page")) || 1),
  };
}

const choices = (list: [string, string][]): FacetOption[] => list.map(([value, label]) => ({ value, label }));

function FilterPanel({ filters, query, isAdmin }: { filters: SearchFilters; query: Query; isAdmin: boolean }) {
  const facet = (title: string, name: string, list: [string, string][]) => (
    <Facet title={title} name={name} options={choices(list)} path="/search" query={query} />
  );
  return (
    <>
      {facet("Type", "type", KIND_OPTIONS)}
      {facet("Court", "court", COURT_OPTIONS.map((court) => [court, court]))}
      {filters.kind === "court" && facet("Case type", "case", CASE_TYPE_OPTIONS)}
      {filters.kind === "court" && facet("Outcome", "outcome", OUTCOME_OPTIONS)}
      {filters.kind === "court" && facet("Filing", "filing", FILING_OPTIONS)}
      {(filters.filing === "motion" || filters.filing === "objection") && facet("Result", "result", RESULTS.map((result) => [result, result]))}
      {facet("Decision", "decision", [
        ["yes", "Has a Decision"],
        ["no", "No Decision found"],
      ])}
      {facet("Year posted", "year", YEARS.map((year) => [String(year), String(year)]))}
      {facet("Search in", "all", [["1", "All posts, including filings"]])}
      {isAdmin && facet("Admin", "review", [["1", "Needs review"]])}
    </>
  );
}

function activeFilters(filters: SearchFilters, query: Query, isReview: boolean): ActiveFilter[] {
  const remove = (key: string) => filterHref("/search", query, { [key]: undefined });
  const label = (list: [string, string][], value: string | undefined) => list.find(([option]) => option === value)?.[1];
  const chips: (ActiveFilter | null)[] = [
    filters.kind ? { label: label(KIND_OPTIONS, filters.kind) ?? filters.kind, href: remove("type") } : null,
    filters.court ? { label: filters.court, href: remove("court") } : null,
    filters.caseType ? { label: CASE_TYPES[filters.caseType], href: remove("case") } : null,
    filters.outcome ? { label: OUTCOMES[filters.outcome], href: remove("outcome") } : null,
    filters.filing ? { label: FILING_TYPES[filters.filing], href: remove("filing") } : null,
    filters.result ? { label: filters.result, href: remove("result") } : null,
    filters.hasDecision !== undefined ? { label: filters.hasDecision ? "Has a Decision" : "No Decision found", href: remove("decision") } : null,
    filters.year ? { label: String(filters.year), href: remove("year") } : null,
    filters.allPosts ? { label: "All posts", href: remove("all") } : null,
    isReview ? { label: "Needs review", href: remove("review") } : null,
  ];
  return chips.filter((chip) => chip !== null);
}

function Result({ hit }: { hit: SearchHit }) {
  const info = describeThread(hit);
  const target = hit.passageId ? `/threads/${hit.threadId}#p${hit.passageId}` : `/threads/${hit.threadId}`;
  return (
    <Card render={<li />} className="gap-1.5 px-4 text-base">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Badge variant="secondary">{info.court ?? info.kindLabel}</Badge>
        {hit.prefix && <Badge variant="outline">{hit.prefix}</Badge>}
        {info.isArchived && <Badge variant="outline">Archived</Badge>}
        <span className="text-muted-foreground">
          {formatDate(hit.postedAt)} ·{" "}
          {hit.matchedIn === "meaning" ? MATCHED_IN.meaning : `matched in ${MATCHED_IN[hit.matchedIn].toLowerCase()}`}
        </span>
      </div>
      <Link href={target} className="font-serif text-lg font-semibold text-balance underline-offset-4 hover:underline">
        {hit.title}
      </Link>
      {hit.matchedIn !== "title" && hit.matchedIn !== "citation" && (
        <p className="text-sm text-muted-foreground">
          {hit.excerpt.map((part, index) =>
            part.isMatch ? (
              <mark key={index} className="rounded-sm bg-[color-mix(in_oklch,var(--bb-verdict)_35%,transparent)] px-0.5 text-foreground">
                {part.text}
              </mark>
            ) : (
              <span key={index}>{part.text}</span>
            ),
          )}
        </p>
      )}
    </Card>
  );
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  await connection();
  const viewer = await requireReader();
  const query = await searchParams;
  const filters = readFilters(query);
  const isReview = viewer.isAdmin && query.review === "1";
  const review = isReview ? await loadReviewItems(getDb()) : null;
  const embedQuery = createQueryEmbedder(process.env.VOYAGE_API_KEY);
  const result = filters.query && !isReview ? await searchDocuments(getDb(), filters, { embedQuery }) : null;

  const chips = activeFilters(filters, query, isReview);
  const panel = <FilterPanel filters={filters} query={query} isAdmin={viewer.isAdmin} />;

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-x-8 gap-y-6 px-4 py-8 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <aside aria-label="Filters" className="hidden lg:row-span-2 lg:row-start-1 lg:block">
        <div className="sticky top-(--sticky-top) flex max-h-[calc(100svh_-_var(--sticky-top)_-_1rem)] flex-col gap-6 overflow-y-auto pb-4">{panel}</div>
      </aside>
      <div className="flex min-w-0 flex-col gap-3 lg:col-start-2">
        <h1 className="font-serif text-3xl font-semibold">Search</h1>
        <form action="/search" role="search" className="flex gap-2">
          <Input
            name="q"
            type="search"
            defaultValue={filters.query}
            placeholder='Ask a question, or search words, "exact phrases" or a case number like [2026] FCR 12'
            aria-label="Search"
            className="h-11 text-base"
          />
          {Object.entries(query).map(([key, value]) =>
            key !== "q" && key !== "page" && typeof value === "string" ? (
              <input key={key} type="hidden" name={key} value={value} />
            ) : null,
          )}
          <Button type="submit" size="lg">
            Search
          </Button>
        </form>
        {embedQuery && (
          <p className="text-xs text-muted-foreground">
            To find text with a similar meaning, searches are also sent to Voyage AI, an outside service. Webcite doesn&apos;t keep
            them.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <FilterSheet active={chips.length}>{panel}</FilterSheet>
          <ActiveFilters filters={chips} clearHref={filterHref("/search", {}, { q: filters.query || undefined })} />
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-6 lg:col-start-2">
        {review && (
          <section aria-labelledby="review" className="flex flex-col gap-3">
            <h2 id="review" className="text-lg font-semibold">
              Needs review ({review.length})
            </h2>
            <ol className="flex flex-col gap-2">
              {review.map((item) => (
                <Card key={item.threadId} size="sm" render={<li />} className="block px-3 text-base">
                  <Link href={`/threads/${item.threadId}`} className="font-medium underline-offset-4 hover:underline">
                    {item.title}
                  </Link>
                  <ul className="mt-1 text-sm text-muted-foreground">
                    {item.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </Card>
              ))}
            </ol>
          </section>
        )}

        {review ? null : !result ? (
          <p className="text-muted-foreground">
            Search legislation, Executive Orders, Court Rules and Decisions. Turn on &ldquo;All posts&rdquo; to include
            filings and discussion.
          </p>
        ) : (
          <>
            {result.duplicateCitation && (
              <Alert>
                <AlertTitle>More than one Case uses this number</AlertTitle>
                <AlertDescription>Check that you cite the right one. Each is listed below.</AlertDescription>
              </Alert>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {result.total === 1 ? "1 document" : `${result.total} documents`}
              {result.lastPage > 1 && ` · page ${result.page} of ${result.lastPage}`}
            </p>
            <ol className="flex flex-col gap-3">
              {result.hits.map((hit) => (
                <Result key={`${hit.matchedIn}-${hit.threadId}`} hit={hit} />
              ))}
            </ol>
            {result.similar.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-sm font-medium text-muted-foreground">Similar spellings</h2>
                <ol className="flex flex-col gap-3">
                  {result.similar.map((hit) => (
                    <Result key={hit.threadId} hit={hit} />
                  ))}
                </ol>
              </section>
            )}
            <Pager path="/search" query={query} page={result.page} lastPage={result.lastPage} />
          </>
        )}
      </div>
    </main>
  );
}

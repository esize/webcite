import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { loadReviewItems } from "@/content/review";
import { createQueryEmbedder } from "@/search/voyage";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

type Query = Record<string, string | string[] | undefined>;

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

function href(query: Query, changes: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && key !== "page") params.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) params.delete(key);
    else params.set(key, value);
  }
  return `/search?${params}`;
}

function FilterRow({
  label,
  name,
  options,
  query,
}: {
  label: string;
  name: string;
  options: [string, string][];
  query: Query;
}) {
  const current = typeof query[name] === "string" ? query[name] : undefined;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
      <Link href={href(query, { [name]: undefined })} aria-current={current ? undefined : "true"}>
        <Badge variant={current ? "outline" : "secondary"}>Any</Badge>
      </Link>
      {options.map(([value, text]) => (
        <Link key={value} href={href(query, { [name]: value })} aria-current={current === value ? "true" : undefined}>
          <Badge variant={current === value ? "default" : "outline"}>{text}</Badge>
        </Link>
      ))}
    </div>
  );
}

function Result({ hit }: { hit: SearchHit }) {
  const info = describeThread(hit);
  const target = hit.passageId ? `/threads/${hit.threadId}#p${hit.passageId}` : `/threads/${hit.threadId}`;
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border bg-card p-4 shadow-sm">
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
    </li>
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

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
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
        <p className="-mt-4 text-xs text-muted-foreground">
          To find text with a similar meaning, searches are also sent to Voyage AI, an outside service. Webcite doesn&apos;t keep
          them.
        </p>
      )}

      <section aria-label="Filters" className="flex flex-col gap-2">
        <FilterRow label="Type" name="type" options={KIND_OPTIONS} query={query} />
        <FilterRow label="Court" name="court" options={COURT_OPTIONS.map((court) => [court, court])} query={query} />
        <FilterRow label="Year posted" name="year" options={YEARS.map((year) => [String(year), String(year)])} query={query} />
        <FilterRow label="Decision" name="decision" options={[["yes", "Has a Decision"], ["no", "No Decision found"]]} query={query} />
        {filters.kind === "court" && (
          <>
            <FilterRow label="Case type" name="case" options={CASE_TYPE_OPTIONS} query={query} />
            <FilterRow label="Outcome" name="outcome" options={OUTCOME_OPTIONS} query={query} />
            <FilterRow label="Filing" name="filing" options={FILING_OPTIONS} query={query} />
            {(filters.filing === "motion" || filters.filing === "objection") && (
              <FilterRow label="Result" name="result" options={RESULTS.map((result) => [result, result])} query={query} />
            )}
          </>
        )}
        <FilterRow label="Search in" name="all" options={[["1", "All posts, including filings"]]} query={query} />
        {viewer.isAdmin && (
          <FilterRow label="Admin" name="review" options={[["1", "Needs review"]]} query={query} />
        )}
      </section>

      {review && (
        <section aria-labelledby="review" className="flex flex-col gap-3">
          <h2 id="review" className="text-lg font-semibold">
            Needs review ({review.length})
          </h2>
          <ol className="flex flex-col gap-2">
            {review.map((item) => (
              <li key={item.threadId} className="rounded-xl border bg-card p-3 shadow-sm">
                <Link href={`/threads/${item.threadId}`} className="font-medium underline-offset-4 hover:underline">
                  {item.title}
                </Link>
                <ul className="mt-1 text-sm text-muted-foreground">
                  {item.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </li>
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
          <nav aria-label="Pages" className="flex gap-4 text-sm">
            {result.page > 1 && <Link className="underline" href={href(query, { page: String(result.page - 1) })}>Previous</Link>}
            {result.page < result.lastPage && (
              <Link className="underline" href={href(query, { page: String(result.page + 1) })}>Next</Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}

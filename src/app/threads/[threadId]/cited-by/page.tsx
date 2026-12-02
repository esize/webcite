import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RemovedNotice } from "@/components/content/removed-notice";
import { CitedByList } from "@/components/document/cited-by";
import { FilterRow, Pager, type Query, queryValue } from "@/components/filter-row";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { CITATOR_PAGE_SIZE, type CitatorFilters, citatorOptions, filterCiting, loadCitingDocuments } from "@/content/citator";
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

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
      <Link href={`/threads/${threadId}`} className="text-sm text-muted-foreground hover:underline">
        ← {result.thread.title}
      </Link>
      <h1 className="font-heading text-2xl font-semibold">
        Cited by {all.length === 1 ? "1 document" : `${all.length} documents`}
      </h1>
      {all.length > 0 && (
        <section aria-label="Filters" className="flex flex-col gap-2">
          {options.hasCases && options.hasLegislation && (
            <FilterRow
              path={path}
              label="Type"
              name="kind"
              options={[
                ["cases", "Cases"],
                ["legislation", "Legislation"],
              ]}
              query={query}
            />
          )}
          {options.courts.length > 1 && (
            <FilterRow path={path} label="Court" name="court" options={options.courts.map((court) => [court, court])} query={query} />
          )}
          {options.outcomes.length > 1 && (
            <FilterRow
              path={path}
              label="Outcome"
              name="outcome"
              options={options.outcomes.map((outcome: Outcome) => [outcome, OUTCOMES[outcome]])}
              query={query}
            />
          )}
          {options.years.length > 1 && (
            <FilterRow path={path} label="Year" name="year" options={options.years.map((year) => [String(year), String(year)])} query={query} />
          )}
          {options.hasDecisions && (
            <FilterRow path={path} label="Cited in" name="decisions" options={[["1", "Decisions only"]]} query={query} />
          )}
        </section>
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
    </main>
  );
}

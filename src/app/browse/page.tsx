import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { FilterRow, Pager, type Query, queryValue } from "@/components/filter-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BROWSE_PAGE_SIZE,
  BROWSE_SORTS,
  type BrowseFilters,
  type BrowseSort,
  browseChoices,
  browseDocuments,
  nodesOf,
} from "@/content/browse";
import { CASE_TYPES, type CaseType } from "@/content/cases";
import { formatDate, KIND_LABELS, LEGISLATION_FORUMS } from "@/content/describe";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import type { Court } from "@/content/search";
import { getDb } from "@/db/client";
import type { ForumKind } from "@/sync/scope";

export const metadata: Metadata = { title: "Browse · Webcite" };

const KINDS: ForumKind[] = ["legislation", "archive", "executive_order", "executive_order_archive", "court"];
const COURT_OPTIONS: Court[] = ["Supreme Court", "Federal Court", "District Court"];
const CASE_TYPE_OPTIONS = (Object.entries(CASE_TYPES) as [CaseType, string][]).filter(([type]) => type !== "unknown");
const OUTCOME_OPTIONS = Object.entries(OUTCOMES) as [Outcome, string][];
const YES_NO = { yes: true, no: false } as Record<string, boolean | undefined>;

function readFilters(query: Query, kind: ForumKind, choices: { years: number[]; statuses: string[] }): BrowseFilters {
  const value = (key: string) => queryValue(query, key);
  const year = Number(value("year"));
  const forum = Number(value("forum"));
  const sort = value("sort");
  const isCourt = kind === "court";
  return {
    kind,
    title: value("q")?.trim().slice(0, 200) || undefined,
    year: choices.years.includes(year) ? year : undefined,
    sort: sort && sort in BROWSE_SORTS ? (sort as BrowseSort) : undefined,
    page: Math.max(1, Number(value("page")) || 1),
    forum: nodesOf(kind).includes(forum) ? forum : undefined,
    status: isCourt ? undefined : choices.statuses.find((status) => status === value("status")),
    court: isCourt ? COURT_OPTIONS.find((court) => court === value("court")) : undefined,
    caseType: isCourt ? CASE_TYPE_OPTIONS.find(([type]) => type === value("case"))?.[0] : undefined,
    outcome: isCourt ? OUTCOME_OPTIONS.find(([outcome]) => outcome === value("outcome"))?.[0] : undefined,
    decided: isCourt ? YES_NO[value("decided") ?? ""] : undefined,
    appealed: isCourt ? YES_NO[value("appealed") ?? ""] : undefined,
  };
}

export default async function BrowsePage({ searchParams }: PageProps<"/browse">) {
  await connection();
  await requireReader();
  const query = await searchParams;
  const kind = (queryValue(query, "kind") ?? "legislation") as ForumKind;
  if (!KINDS.includes(kind)) notFound();

  const db = getDb();
  const choices = await browseChoices(db, kind);
  const filters = readFilters(query, kind, choices);
  const result = await browseDocuments(db, filters);
  const page = filters.page ?? 1;
  const lastPage = Math.max(1, Math.ceil(result.total / BROWSE_PAGE_SIZE));
  const forums = nodesOf(kind).filter((node) => LEGISLATION_FORUMS[node]);
  const row = (label: string, name: string, options: [string, string][], anyLabel?: string) => (
    <FilterRow path="/browse" label={label} name={name} options={options} query={query} anyLabel={anyLabel} />
  );

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Browse</h1>
      <nav aria-label="Document types" className="flex flex-wrap gap-2">
        {KINDS.map((item) => (
          <Link key={item} href={`/browse?kind=${item}`} aria-current={item === kind ? "page" : undefined}>
            <Badge variant={item === kind ? "default" : "outline"}>{item === "court" ? "Cases" : KIND_LABELS[item]}</Badge>
          </Link>
        ))}
      </nav>

      <form action="/browse" className="flex gap-2">
        <Input name="q" type="search" defaultValue={filters.title ?? ""} placeholder="Title contains…" aria-label="Title contains" />
        {Object.entries(query).map(([key, value]) =>
          key !== "q" && key !== "page" && typeof value === "string" ? <input key={key} type="hidden" name={key} value={value} /> : null,
        )}
        {!query.kind && <input type="hidden" name="kind" value={kind} />}
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <section aria-label="Filters" className="flex flex-col gap-2">
        {row("Sort", "sort", Object.entries(BROWSE_SORTS).filter(([sort]) => sort !== "newest"), BROWSE_SORTS.newest)}
        {row("Year", "year", choices.years.map((year) => [String(year), String(year)]))}
        {forums.length > 1 && row("Forum", "forum", forums.map((node) => [String(node), LEGISLATION_FORUMS[node]]))}
        {kind !== "court" && choices.statuses.length > 0 && row("Status", "status", choices.statuses.map((status) => [status, status]))}
        {kind === "court" && (
          <>
            {row("Court", "court", COURT_OPTIONS.map((court) => [court, court]))}
            {row("Case type", "case", CASE_TYPE_OPTIONS)}
            {row("Outcome", "outcome", OUTCOME_OPTIONS)}
            {row("Decided", "decided", [
              ["yes", "Decided"],
              ["no", "Not decided"],
            ])}
            {row("Appealed", "appealed", [
              ["yes", "Appealed"],
              ["no", "Not appealed"],
            ])}
          </>
        )}
      </section>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {result.total === 1 ? "1 document" : `${result.total} documents`}
        {lastPage > 1 && ` · page ${page} of ${lastPage}`}
      </p>
      <ul className="flex flex-col divide-y">
        {result.rows.map((item) => (
          <li key={item.threadId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
            <Link className="font-medium underline-offset-4 hover:underline" href={`/threads/${item.threadId}`}>
              {item.title}
            </Link>
            {item.status && <Badge variant="outline">{item.status}</Badge>}
            <span className="text-sm text-muted-foreground">{formatDate(item.postedAt)}</span>
            {item.citedBy !== null && (
              <span className="text-sm text-muted-foreground">
                {item.citedBy === 1 ? "cited by 1 document" : `cited by ${item.citedBy} documents`}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Pager path="/browse" query={query} page={page} lastPage={lastPage} />
    </main>
  );
}

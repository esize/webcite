import { Building2, CircleHelp, Search, User } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { ChoiceToggle } from "@/components/choice-toggle";
import { filterHref, Pager, type Query, queryValue } from "@/components/filter-row";
import { Page, PageHeader } from "@/components/page";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  listPeople,
  listUnlinkedNames,
  PEOPLE_PAGE_SIZE,
  PEOPLE_SORTS,
  type PeopleFilters,
  type PeopleRow,
  type PeopleSort,
  type UnlinkedName,
} from "@/content/people-list";
import type { PersonKind } from "@/content/roles";
import { getDb } from "@/db/client";

export const metadata: Metadata = { title: "People" };

const KINDS = { all: "All", individual: "Individuals", organization: "Organizations", unlinked: "Unlinked names" } as const;

function readFilters(query: Query): PeopleFilters & { unlinked: boolean } {
  const kind = queryValue(query, "kind");
  const sort = queryValue(query, "sort");
  const page = Number(queryValue(query, "page"));
  return {
    name: queryValue(query, "q"),
    kind: kind === "individual" || kind === "organization" ? (kind as PersonKind) : undefined,
    sort: sort && sort in PEOPLE_SORTS ? (sort as PeopleSort) : undefined,
    page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    unlinked: kind === "unlinked",
  };
}

/** A name in Cases that isn't linked to a Person, with a search for the Cases it appears in. */
function UnlinkedItem({ item }: { item: UnlinkedName }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not linked to a Person" />
      <Link href={`/search?q=${encodeURIComponent(item.name)}`} className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline">
        {item.name}
      </Link>
      <span className="shrink-0 text-muted-foreground tabular-nums">{item.cases === 1 ? "1 Case" : `${item.cases} Cases`}</span>
    </li>
  );
}

function PersonItem({ person }: { person: PeopleRow }) {
  const Icon = person.kind === "organization" ? Building2 : User;
  const shown = person.otherNames.slice(0, 3);
  const more = person.otherNames.length - shown.length;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={person.kind === "organization" ? "Organization" : "Individual"} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link href={`/people/${person.personId}`} className="font-medium underline-offset-4 hover:underline">
          {person.displayName}
        </Link>
        {shown.length > 0 && (
          <span className="truncate text-muted-foreground">
            Also {shown.join(", ")}
            {more > 0 && ` and ${more} more`}
          </span>
        )}
      </div>
      <span className="shrink-0 text-muted-foreground tabular-nums">{person.cases === 1 ? "1 Case" : `${person.cases} Cases`}</span>
    </li>
  );
}

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  await connection();
  await requireReader();
  const query = await searchParams;
  const filters = readFilters(query);
  const result = filters.unlinked
    ? { unlinked: await listUnlinkedNames(getDb(), filters), people: null }
    : { unlinked: null, people: await listPeople(getDb(), filters) };
  const total = (result.people ?? result.unlinked).total;
  const page = filters.page ?? 1;
  const lastPage = Math.max(1, Math.ceil(total / PEOPLE_PAGE_SIZE));
  const sort = filters.sort ?? "cases";
  const kind = filters.unlinked ? "unlinked" : (filters.kind ?? "all");

  return (
    <Page>
      <PageHeader title="People" description="Individuals and organizations in Cases. Search finds them by any name they go by." />

      <div className="flex flex-wrap items-center gap-2">
        <form action="/people" role="search" className="relative min-w-0 flex-1 basis-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" defaultValue={filters.name ?? ""} placeholder="Search any name" aria-label="Name contains" className="pl-8" />
          {kind !== "all" && <input type="hidden" name="kind" value={kind} />}
          {filters.sort && <input type="hidden" name="sort" value={filters.sort} />}
        </form>
        <ChoiceToggle
          label="Kind"
          value={kind}
          options={(Object.entries(KINDS) as [keyof typeof KINDS, string][]).map(([key, label]) => ({
            value: key,
            label,
            href: filterHref("/people", query, { kind: key === "all" ? undefined : key }),
          }))}
        />
        <ChoiceToggle
          label="Sort"
          value={sort}
          options={(Object.entries(PEOPLE_SORTS) as [PeopleSort, string][]).map(([key, label]) => ({
            value: key,
            label,
            href: filterHref("/people", query, { sort: key === "cases" ? undefined : key }),
          }))}
        />
      </div>

      <p role="status" className="text-sm text-muted-foreground">
        {result.unlinked
          ? `${total === 1 ? "1 name" : `${total.toLocaleString("en-US")} names`} in Cases not linked to anyone yet`
          : total === 1
            ? "1 person"
            : `${total.toLocaleString("en-US")} people`}
        {lastPage > 1 && ` · page ${page} of ${lastPage}`}
      </p>

      {total === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>Nobody matches</EmptyTitle>
            <EmptyDescription>
              Try another name, or{" "}
              <Link href="/people" className="underline underline-offset-4">
                show everyone
              </Link>
              .
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card text-sm">
          {result.people?.rows.map((person) => <PersonItem key={person.personId} person={person} />)}
          {result.unlinked?.rows.map((item) => <UnlinkedItem key={item.name} item={item} />)}
        </ul>
      )}
      <Pager path="/people" query={query} page={page} lastPage={lastPage} />
    </Page>
  );
}

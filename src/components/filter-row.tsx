import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Query = Record<string, string | string[] | undefined>;

/** The page's URL with some query values changed, back on the first page. */
export function filterHref(path: string, query: Query, changes: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && key !== "page") params.set(key, value);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) params.delete(key);
    else params.set(key, value);
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

/** A single string value from the page's query. */
export const queryValue = (query: Query, key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);

export type FacetOption = { value: string; label: string; count?: number };

const formatCount = (count: number) => count.toLocaleString("en-US");

/**
 * One filter as a short list of choices, each a link that sets its query
 * value or, when already chosen, clears it. Choices with a count of zero are
 * left out unless chosen, and long lists fold away after `visible`.
 */
export function Facet({
  title,
  name,
  options,
  path,
  query,
  visible = 6,
}: {
  title: string;
  name: string;
  options: FacetOption[];
  path: string;
  query: Query;
  visible?: number;
}) {
  const current = queryValue(query, name);
  const shown = options.filter((option) => option.count !== 0 || option.value === current);
  if (shown.length === 0) return null;
  const item = (option: FacetOption) => {
    const selected = option.value === current;
    return (
      <li key={option.value}>
        <Link
          href={filterHref(path, query, { [name]: selected ? undefined : option.value })}
          aria-current={selected ? "true" : undefined}
          className={cn(
            "group/option flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted",
            selected && "bg-muted font-medium",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors group-hover/option:border-foreground/40",
              selected && "border-primary bg-primary text-primary-foreground group-hover/option:border-primary",
            )}
          >
            {selected && <Check className="size-3" strokeWidth={3} />}
          </span>
          <span className="min-w-0 flex-1 truncate">{option.label}</span>
          {option.count !== undefined && (
            <span className="text-xs text-muted-foreground tabular-nums">{formatCount(option.count)}</span>
          )}
        </Link>
      </li>
    );
  };
  // A chosen option stays in view even when it would otherwise fold away.
  const folded = shown.length > visible + 1;
  const first = folded ? shown.slice(0, visible) : shown;
  const rest = folded ? shown.slice(visible) : [];
  const hiddenChoice = rest.find((option) => option.value === current);
  return (
    <section aria-labelledby={`facet-${name}`} className="flex flex-col gap-1.5">
      <h3 id={`facet-${name}`} className="px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <ul className="flex flex-col">
        {first.map(item)}
        {hiddenChoice && item(hiddenChoice)}
      </ul>
      {rest.length > 0 && (
        <details className="group/more">
          <summary className="cursor-pointer list-none px-2 py-1 text-xs text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">Show {rest.length} more</span>
            <span className="hidden group-open/more:inline">Show fewer</span>
          </summary>
          <ul className="flex flex-col">{rest.filter((option) => option !== hiddenChoice).map(item)}</ul>
        </details>
      )}
    </section>
  );
}

/**
 * Years as a bar chart, each bar as tall as its count and a link that
 * filters to that year. Years with nothing between the first and last still
 * get a slot, so gaps show.
 */
export function YearChart({ counts, path, query, name = "year" }: { counts: Map<string, number>; path: string; query: Query; name?: string }) {
  const current = queryValue(query, name);
  const years = [...counts.keys()].map(Number).filter(Number.isFinite);
  if (years.length === 0) return null;
  const first = Math.min(...years);
  const last = Math.max(...years);
  const slots = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const highest = Math.max(...counts.values());
  return (
    <section aria-labelledby={`facet-${name}`} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-2">
        <h3 id={`facet-${name}`} className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Year posted
        </h3>
        {current && (
          <Link href={filterHref(path, query, { [name]: undefined })} className="text-xs text-muted-foreground hover:text-foreground">
            All years
          </Link>
        )}
      </div>
      <ul className="flex h-28 items-end justify-center gap-1 px-2">
        {slots.map((year) => {
          const count = counts.get(String(year)) ?? 0;
          const selected = current === String(year);
          const label = `${year}, ${count === 1 ? "1 document" : `${formatCount(count)} documents`}`;
          const bar = (
            <>
              <span
                className={cn(
                  "w-full rounded-t-sm transition-colors",
                  selected ? "bg-primary" : current ? "bg-muted-foreground/25" : "bg-muted-foreground/45",
                  count > 0 && "group-hover/bar:bg-primary/70",
                )}
                style={{ height: count > 0 ? `max(${(count / highest) * 100}%, 3px)` : "1px" }}
              />
              <span className={cn("text-[10px] tabular-nums text-muted-foreground", selected && "font-semibold text-foreground")}>
                {slots.length > 6 ? `’${String(year).slice(2)}` : year}
              </span>
            </>
          );
          return (
            <li key={year} className="flex h-full max-w-9 min-w-0 flex-1">
              {count > 0 ? (
                <Link
                  href={filterHref(path, query, { [name]: selected ? undefined : String(year) })}
                  aria-label={label}
                  aria-current={selected ? "true" : undefined}
                  title={label}
                  className="group/bar flex h-full w-full flex-col items-center justify-end gap-1 rounded-sm"
                >
                  {bar}
                </Link>
              ) : (
                <span title={label} className="flex h-full w-full flex-col items-center justify-end gap-1">
                  {bar}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export type ActiveFilter = { label: string; href: string };

/** The filters in use, each removable, and a link that clears them all. */
export function ActiveFilters({ filters, clearHref }: { filters: ActiveFilter[]; clearHref: string }) {
  if (filters.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Filters in use" role="group">
      {filters.map((filter) => (
        <Badge
          key={filter.href}
          variant="secondary"
          className="h-6 gap-1 pr-1.5 text-xs"
          render={<Link href={filter.href} aria-label={`Remove filter: ${filter.label}`} />}
        >
          {filter.label}
          <X data-icon="inline-end" />
        </Badge>
      ))}
      {filters.length > 1 && (
        <Link href={clearHref} className="px-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Clear all
        </Link>
      )}
    </div>
  );
}

/** Links between choices that sort or switch a list, shown as one segmented control. */
export function Segmented({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-muted p-0.5">
      {children}
    </nav>
  );
}

export function SegmentedLink({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={cn(
        "rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
        current && "bg-background text-foreground shadow-sm",
      )}
    >
      {children}
    </Link>
  );
}

/** Previous and next links that keep the page's filters. */
export function Pager({ path, query, page, lastPage }: { path: string; query: Query; page: number; lastPage: number }) {
  if (lastPage <= 1) return null;
  const href = (to: number) => filterHref(path, query, { page: to > 1 ? String(to) : undefined });
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4 border-t pt-4 text-sm">
      {page > 1 ? (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href(page - 1)} />}>
          <ChevronLeft data-icon="inline-start" />
          Previous
        </Button>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground tabular-nums">
        Page {page} of {lastPage}
      </span>
      {page < lastPage ? (
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href(page + 1)} />}>
          Next
          <ChevronRight data-icon="inline-end" />
        </Button>
      ) : (
        <span />
      )}
    </nav>
  );
}

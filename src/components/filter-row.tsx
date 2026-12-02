import Link from "next/link";
import { Badge } from "@/components/ui/badge";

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

/** A row of chips that set one query value, kept in the URL. */
export function FilterRow({
  path,
  label,
  name,
  options,
  query,
  anyLabel = "Any",
}: {
  path: string;
  label: string;
  name: string;
  options: [string, string][];
  query: Query;
  /** The chip for no value, such as "Newest" for a sort. */
  anyLabel?: string;
}) {
  const current = typeof query[name] === "string" ? query[name] : undefined;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
      <Link href={filterHref(path, query, { [name]: undefined })} aria-current={current ? undefined : "true"}>
        <Badge variant={current ? "outline" : "secondary"}>{anyLabel}</Badge>
      </Link>
      {options.map(([value, text]) => (
        <Link key={value} href={filterHref(path, query, { [name]: value })} aria-current={current === value ? "true" : undefined}>
          <Badge variant={current === value ? "default" : "outline"}>{text}</Badge>
        </Link>
      ))}
    </div>
  );
}

/** Previous and next links that keep the page's filters. */
export function Pager({ path, query, page, lastPage }: { path: string; query: Query; page: number; lastPage: number }) {
  if (lastPage <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex gap-4 text-sm">
      {page > 1 && (
        <Link className="underline" href={filterHref(path, query, { page: String(page - 1) })}>
          Previous
        </Link>
      )}
      {page < lastPage && (
        <Link className="underline" href={filterHref(path, query, { page: String(page + 1) })}>
          Next
        </Link>
      )}
    </nav>
  );
}

/** A single string value from the page's query. */
export const queryValue = (query: Query, key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);

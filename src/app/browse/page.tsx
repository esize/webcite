import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { formatDate, KIND_LABELS } from "@/content/describe";
import { loadBrowse } from "@/content/documents";
import type { ForumKind } from "@/sync/scope";

const KINDS: ForumKind[] = [
  "legislation",
  "archive",
  "executive_order",
  "executive_order_archive",
  "court",
];
const PAGE_SIZE = 100;

export default async function BrowsePage({ searchParams }: PageProps<"/browse">) {
  const query = await searchParams;
  const kind = typeof query.kind === "string" ? query.kind : "legislation";
  const page = Math.max(1, Number(query.page) || 1);
  if (!KINDS.includes(kind as ForumKind)) notFound();

  const result = await loadBrowse(kind, page, PAGE_SIZE);
  if (!result) notFound();
  const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Browse</h1>
      <nav aria-label="Document types" className="flex flex-wrap gap-2">
        {KINDS.map((item) => (
          <Link key={item} href={`/browse?kind=${item}`} aria-current={item === kind ? "page" : undefined}>
            <Badge variant={item === kind ? "default" : "outline"}>
              {item === "court" ? "Cases" : KIND_LABELS[item]}
            </Badge>
          </Link>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground">
        {result.total} items · page {page} of {lastPage}
      </p>
      <ul className="flex flex-col divide-y">
        {result.rows.map((row) => (
          <li key={row.threadId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
            <Link className="font-medium underline-offset-4 hover:underline" href={`/threads/${row.threadId}`}>
              {row.title}
            </Link>
            {row.prefix && <Badge variant="outline">{row.prefix}</Badge>}
            <span className="text-sm text-muted-foreground">{formatDate(row.postedAt)}</span>
          </li>
        ))}
      </ul>
      <nav aria-label="Pages" className="flex gap-4 text-sm">
        {page > 1 && <Link className="underline" href={`/browse?kind=${kind}&page=${page - 1}`}>Previous</Link>}
        {page < lastPage && <Link className="underline" href={`/browse?kind=${kind}&page=${page + 1}`}>Next</Link>}
      </nav>
    </main>
  );
}

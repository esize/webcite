import { Search } from "lucide-react";
import Link from "next/link";
import { requireReader } from "@/auth/access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const BROWSE = [
  ["Legislation", "/browse?kind=legislation"],
  ["Cases", "/browse?kind=court"],
  ["Executive Orders", "/browse?kind=executive_order"],
  ["Archive", "/browse?kind=archive"],
] as const;

export default async function Home() {
  await requireReader();
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-16 sm:px-6">
      <div>
        <h1 className="font-serif text-4xl font-semibold">Webcite</h1>
        <p className="mt-3 text-muted-foreground">
          An unofficial, private reference for finding and citing DemocracyCraft law. The forum is always the
          authority.
        </p>
      </div>
      <form action="/search" role="search" className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            name="q"
            type="search"
            aria-label="Search the law"
            placeholder='Words, "exact phrases" or a case number like [2026] FCR 12'
            className="h-11 pl-9 text-base"
          />
        </div>
        <Button type="submit" size="lg">
          Search
        </Button>
      </form>
      <nav aria-label="Browse" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {BROWSE.map(([label, href]) => (
          <Link key={href} href={href} className="underline underline-offset-4">
            {label}
          </Link>
        ))}
      </nav>
    </main>
  );
}

import Link from "next/link";
import { requireReader } from "@/auth/access";
import { SearchBox } from "@/components/search-box";

const BROWSE = [
  ["Legislation", "/browse?kind=legislation"],
  ["Cases", "/browse?kind=court"],
  ["Executive Orders", "/browse?kind=executive_order"],
  ["Archive", "/browse?kind=archive"],
  ["Towns", "/browse?kind=town"],
] as const;

export default async function Home() {
  await requireReader();
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-16 sm:px-6">
      <div>
        <h1 className="font-serif text-4xl font-semibold">WebCite</h1>
        <p className="mt-3 text-muted-foreground">
          An unofficial, private reference for finding and citing DemocracyCraft law. The forum is always the
          authority.
        </p>
      </div>
      <SearchBox />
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

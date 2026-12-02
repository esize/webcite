import { BookOpen, Search } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

const LINKS = [
  ["Legislation", "/browse?kind=legislation"],
  ["Cases", "/browse?kind=court"],
  ["Executive Orders", "/browse?kind=executive_order"],
  ["Archive", "/browse?kind=archive"],
  ["Saved", "/saved"],
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:gap-6 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-serif text-lg font-semibold">
          <BookOpen className="size-5" aria-hidden /> Webcite
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-4 text-sm md:flex">
          {LINKS.map(([label, href]) => (
            <Link key={href} href={href} className="text-muted-foreground hover:text-foreground">
              {label}
            </Link>
          ))}
        </nav>
        <form action="/search" role="search" className="relative ml-auto w-full max-w-xs">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input name="q" type="search" placeholder="Search the law" aria-label="Search" className="pl-8" />
        </form>
        <Badge variant="outline" className="hidden sm:inline-flex">
          Unofficial
        </Badge>
        <ThemeToggle />
      </div>
    </header>
  );
}

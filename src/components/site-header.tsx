import { BookOpen } from "lucide-react";
import Link from "next/link";
import { getViewer } from "@/auth/access";
import { SearchCommand } from "@/components/search-command";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { Badge } from "@/components/ui/badge";

const LINKS = [
  ["Browse", "/browse"],
  ["Drafts", "/drafts"],
  ["Saved", "/saved"],
] as const;

export async function SiteHeader() {
  const viewer = await getViewer();
  const isReader = viewer.status === "reader";
  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:gap-6 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-serif text-lg font-semibold">
          <BookOpen className="size-5" aria-hidden /> Webcite
        </Link>
        {isReader && (
        <nav aria-label="Main" className="hidden items-center gap-4 text-sm md:flex">
          {[...LINKS, ...(viewer.canEdit ? ([["Templates", "/templates"]] as const) : [])].map(([label, href]) => (
            <Link key={href} href={href} className="text-muted-foreground hover:text-foreground">
              {label}
            </Link>
          ))}
        </nav>
        )}
        {isReader ? (
        <SearchCommand canEditTemplates={viewer.canEdit} />
        ) : (
          <span className="ml-auto" />
        )}
        <Badge variant="outline" className="hidden sm:inline-flex">
          Unofficial
        </Badge>
        <ThemeToggle />
        {viewer.status === "reader" && <UserMenu name={viewer.name} isAdmin={viewer.isAdmin} />}
      </div>
    </header>
  );
}

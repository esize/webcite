import { BookOpen } from "lucide-react";
import Link from "next/link";
import { getViewer } from "@/auth/access";
import { NewDraftMenu } from "@/components/new-draft-menu";
import { SearchCommand } from "@/components/search-command";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";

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
      <div className="mx-auto flex h-15 max-w-7xl items-center gap-4 px-4 sm:gap-6 sm:px-6">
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
          <>
            <SearchCommand canEditTemplates={viewer.canEdit} />
            <NewDraftMenu />
          </>
        ) : (
          <span className="ml-auto" />
        )}
        <ThemeToggle />
        {viewer.status === "reader" && <UserMenu userId={viewer.userId} name={viewer.name} image={viewer.image} isAdmin={viewer.isAdmin} />}
      </div>
    </header>
  );
}

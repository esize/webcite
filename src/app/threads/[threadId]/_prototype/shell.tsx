// PROTOTYPE E/F: A's top navigation, contents sidebar and citation panel.
import { BookOpen, ExternalLink, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatTime, threadUrl } from "@/content/describe";
import { facts, sampleCitation, type ThreadData } from "./data";

export type NavGroup = {
  title: string;
  items: { label: string; href: string; detail?: string; color?: string; depth?: number; isStrong?: boolean }[];
};

export function Shell({
  variant,
  data,
  nav,
  children,
}: {
  variant: string;
  data: ThreadData;
  nav: NavGroup[];
  children: ReactNode;
}) {
  const { thread, posts } = data;
  const { info } = facts(data);
  const citation = sampleCitation(data);

  return (
    <div data-prototype-variant={variant} className="min-h-svh bg-muted/30">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-6 py-3">
          <Link href="/" className="flex items-center gap-2 font-serif text-lg font-semibold">
            <BookOpen className="size-5" aria-hidden /> Webcite
          </Link>
          <nav className="hidden items-center gap-4 text-sm md:flex">
            <Link href="/browse?kind=legislation" className="text-muted-foreground hover:text-foreground">Legislation</Link>
            <Link href="/browse?kind=court" className="text-muted-foreground hover:text-foreground">Cases</Link>
            <Link href="/browse?kind=executive_order" className="text-muted-foreground hover:text-foreground">Executive Orders</Link>
            <Link href="/browse?kind=archive" className="text-muted-foreground hover:text-foreground">Archive</Link>
            <span className="text-muted-foreground">Saved</span>
          </nav>
          <div className="relative ml-auto w-full max-w-xs">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input placeholder="Search the law" className="pl-8" />
          </div>
          <Badge variant="outline">Unofficial</Badge>
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[230px_minmax(0,1fr)_280px]">
        <nav aria-label="Contents" className="hidden lg:block">
          <div className="sticky top-20 flex max-h-[calc(100svh-6rem)] flex-col gap-5 overflow-y-auto text-sm">
            {nav.map((group) => (
              <div key={group.title} className="flex flex-col gap-0.5">
                <p className="mb-1 px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{group.title}</p>
                {group.items.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className="flex items-baseline gap-2 rounded px-2 py-1 hover:bg-muted"
                    style={{ paddingLeft: `${0.5 + (item.depth ?? 0) * 0.75}rem` }}
                  >
                    {item.color && <span className="size-2 shrink-0 self-center rounded-full" style={{ background: item.color }} aria-hidden />}
                    <span className={item.isStrong ? "truncate font-semibold" : "truncate"}>{item.label}</span>
                    {item.detail && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{item.detail}</span>}
                  </a>
                ))}
              </div>
            ))}
          </div>
        </nav>

        <article className="min-w-0 rounded-xl border bg-background px-6 py-8 shadow-sm sm:px-10">
          <p className="text-sm text-muted-foreground">
            {info.court ?? info.kindLabel}
            {thread.prefix && ` · ${thread.prefix}`}
          </p>
          <h1 className="mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-4xl">{thread.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Posted {formatDate(thread.postedAt)} · {posts.length} posts · checked {formatTime(thread.checkedAt)}
          </p>
          {info.notices.map((notice) => (
            <p key={notice.title} className="mt-4 rounded-lg bg-muted/60 px-4 py-3 text-sm">
              <strong>{notice.title}.</strong> {notice.body}
            </p>
          ))}
          <div className="mt-8">{children}</div>
        </article>

        <aside className="hidden lg:block">
          <div className="sticky top-20 flex flex-col gap-4">
            <div className="rounded-xl border bg-background p-4 shadow-sm">
              <h2 className="text-sm font-semibold">Cite this document</h2>
              <p className="mt-1 text-xs text-muted-foreground">Click any passage to cite it instead.</p>
              <Tabs defaultValue="bbcode" className="mt-3">
                <TabsList>
                  <TabsTrigger value="bbcode">BBCode</TabsTrigger>
                  <TabsTrigger value="plain">Text</TabsTrigger>
                  <TabsTrigger value="markdown">Markdown</TabsTrigger>
                </TabsList>
                {(["bbcode", "plain", "markdown"] as const).map((format) => (
                  <TabsContent key={format} value={format}>
                    <pre className="mt-2 rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{citation[format]}</pre>
                  </TabsContent>
                ))}
              </Tabs>
              <Button className="mt-3 w-full" size="sm">Copy citation</Button>
            </div>
            <div className="rounded-xl border bg-background p-4 text-sm shadow-sm">
              <a href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline">
                View on the forum <ExternalLink className="size-3" aria-hidden />
              </a>
              <Button variant="outline" size="sm" className="mt-3 w-full">Bookmark</Button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export const docketNav = (data: ThreadData): NavGroup[] => {
  const { summaries } = facts(data);
  return [
    {
      title: "Docket",
      items: summaries.map(({ post, cards, isDecision }) => ({
        label: cards[0]?.title ?? "Reply",
        href: `#post-${post.postId}`,
        detail: formatDate(post.postedAt),
        color: cards[0] ? `var(--bb-${cards[0].style}-border)` : "var(--border)",
        isStrong: isDecision,
      })),
    },
  ];
};

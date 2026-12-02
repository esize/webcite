// PROTOTYPE A: Reading room. A book-like reader with an outline and a citation panel.
import { BookOpen, ExternalLink, Gavel, Search } from "lucide-react";
import Link from "next/link";
import { PostBody } from "@/components/content/post-body";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatTime, threadUrl } from "@/content/describe";
import { facts, outline, sampleCitation, type ThreadData } from "./data";

export function VariantA({ data }: { data: ThreadData }) {
  const { thread, posts, storedAttachments } = data;
  const { info, summaries, decisions } = facts(data);
  const sections = info.isCourt ? [] : outline(posts[0]);
  const citation = sampleCitation(data);

  return (
    <div data-prototype-variant="A" className="min-h-svh bg-muted/30">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-3">
          <Link href="/" className="flex items-center gap-2 font-serif text-lg font-semibold">
            <BookOpen className="size-5" aria-hidden /> Webcite
          </Link>
          <div className="relative max-w-md flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input placeholder="Search Acts, Cases and Executive Orders" className="pl-8" />
          </div>
          <Badge variant="outline" className="ml-auto">Unofficial</Badge>
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[220px_minmax(0,1fr)_280px]">
        <nav aria-label="Contents" className="hidden lg:block">
          <div className="sticky top-20 flex max-h-[calc(100svh-6rem)] flex-col gap-1 overflow-y-auto text-sm">
            <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {info.isCourt ? "Docket" : "Contents"}
            </p>
            {info.isCourt
              ? summaries.map(({ post, cards, isDecision }) => (
                  <a key={post.postId} href={`#post-${post.postId}`} className="flex items-baseline gap-2 rounded px-2 py-1 hover:bg-muted">
                    <span className={isDecision ? "font-semibold" : ""}>{cards[0]?.title ?? "Reply"}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{formatDate(post.postedAt)}</span>
                  </a>
                ))
              : sections.map((item) => (
                  <a
                    key={item.anchor}
                    href={`#${item.anchor}`}
                    className="truncate rounded px-2 py-1 hover:bg-muted"
                    style={{ paddingLeft: `${0.5 + item.depth * 0.75}rem` }}
                  >
                    {item.label}
                  </a>
                ))}
            {!info.isCourt && posts.length > 1 && (
              <a href="#history" className="mt-2 rounded px-2 py-1 text-muted-foreground hover:bg-muted">
                Amendments and history ({posts.length - 1})
              </a>
            )}
          </div>
        </nav>

        <article className="min-w-0 rounded-xl border bg-background px-6 py-8 shadow-sm sm:px-12">
          <p className="text-sm text-muted-foreground">
            {info.court ?? info.kindLabel}
            {thread.prefix && ` · ${thread.prefix}`}
          </p>
          <h1 className="mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-4xl">
            {thread.title}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Posted {formatDate(thread.postedAt)} · {posts.length} posts · checked {formatTime(thread.checkedAt)}
          </p>

          {decisions.length > 0 && (
            <div className="mt-6 flex items-center gap-3 rounded-lg border-l-4 border-[var(--bb-verdict-border)] bg-muted/50 px-4 py-3 text-sm">
              <Gavel className="size-4 shrink-0" aria-hidden />
              <span>
                Decided by {decisions[0].post.authorName} on {formatDate(decisions[0].post.postedAt)}.{" "}
                <a href={`#post-${decisions[0].post.postId}`} className="underline">Read the verdict</a>
              </span>
            </div>
          )}

          <Separator className="my-8" />

          <div className="flex flex-col gap-10 font-serif text-[1.0625rem] leading-relaxed">
            {posts.map((post, index) => (
              <section key={post.postId} id={post.postId === posts[1]?.postId ? "history" : undefined}>
                {index === 1 && !info.isCourt && (
                  <h2 className="mb-6 font-sans text-lg font-semibold">Amendments and history</h2>
                )}
                <div id={`post-${post.postId}`} className="scroll-mt-24">
                  <p className="mb-3 font-sans text-xs text-muted-foreground">
                    {post.authorName} · {formatDate(post.postedAt)}
                  </p>
                  <PostBody
                    postId={post.postId}
                    message={post.message}
                    stored={post.passages}
                    isAmendmentMaterial={!info.isCourt && index > 0}
                    storedAttachments={storedAttachments}
                  />
                </div>
              </section>
            ))}
          </div>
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

// PROTOTYPE B: Research workbench. A dense three-pane app layout.
import { ExternalLink, Filter, Gavel, Library, Search } from "lucide-react";
import Link from "next/link";
import { PostBody } from "@/components/content/post-body";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatTime, threadUrl } from "@/content/describe";
import { cn } from "@/lib/utils";
import { facts, sampleCitation, type ThreadData } from "./data";

export type RelatedThread = { threadId: number; title: string; prefix: string | null; postedAt: Date };

export function VariantB({ data, related }: { data: ThreadData; related: RelatedThread[] }) {
  const { thread, posts, storedAttachments } = data;
  const { info, summaries, decisions, edited } = facts(data);
  const citation = sampleCitation(data);

  return (
    <div data-prototype-variant="B" className="flex h-svh flex-col text-sm">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
        <Link href="/" className="flex items-center gap-1.5 font-semibold">
          <Library className="size-4" aria-hidden /> Webcite
        </Link>
        <div className="relative mx-auto w-full max-w-xl">
          <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input placeholder="Search everything" className="h-8 pl-8" />
          <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">⌘K</Kbd>
        </div>
        <ThemeToggle />
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)_300px]">
        <aside className="flex min-h-0 flex-col border-r">
          <div className="flex items-center gap-2 border-b p-2">
            <Filter className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="font-medium">{info.isCourt ? "Cases" : info.kindLabel}</span>
            <Badge variant="secondary" className="ml-auto">{related.length}</Badge>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {related.map((item) => (
              <li key={item.threadId}>
                <Link
                  href={`/threads/${item.threadId}?variant=B`}
                  className={cn(
                    "flex flex-col gap-0.5 border-b px-3 py-2 hover:bg-muted",
                    item.threadId === thread.threadId && "bg-muted shadow-[inset_3px_0_0_var(--primary)]",
                  )}
                >
                  <span className="line-clamp-2 font-medium">{item.title}</span>
                  <span className="flex gap-2 text-xs text-muted-foreground">
                    {item.prefix && <span>{item.prefix}</span>}
                    <span className="ml-auto">{formatDate(item.postedAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <main className="min-h-0 overflow-y-auto">
          <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/95 px-6 py-2 backdrop-blur">
            <h1 className="truncate font-semibold">{thread.title}</h1>
            <Badge variant="outline" className="shrink-0">{info.court ?? info.kindLabel}</Badge>
          </div>
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6 text-[0.9375rem]">
            {summaries.map(({ post, cards, isDecision }) => (
              <article key={post.postId} id={`post-${post.postId}`} className="scroll-mt-14">
                <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{post.authorName}</span>
                  <span>{formatDate(post.postedAt)}</span>
                  {cards[0] && <Badge variant="secondary">{cards[0].title}</Badge>}
                  {isDecision && <Badge>Decision</Badge>}
                  <span className="ml-auto">#{post.position + 1}</span>
                </div>
                <PostBody
                  postId={post.postId}
                  message={post.message}
                  stored={post.passages}
                  isAmendmentMaterial={!info.isCourt && post.postId !== thread.firstPostId}
                  storedAttachments={storedAttachments}
                />
              </article>
            ))}
          </div>
        </main>

        <aside className="min-h-0 overflow-y-auto border-l p-3">
          <Tabs defaultValue="details">
            <TabsList className="w-full">
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="decisions">Decisions</TabsTrigger>
              <TabsTrigger value="cite">Cite</TabsTrigger>
            </TabsList>
            <TabsContent value="details">
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-muted-foreground">Type</dt>
                <dd>{info.court ?? info.kindLabel}</dd>
                <dt className="text-muted-foreground">Forum status</dt>
                <dd>{thread.prefix ?? "None"}</dd>
                <dt className="text-muted-foreground">Posted</dt>
                <dd>{formatDate(thread.postedAt)}</dd>
                <dt className="text-muted-foreground">Posts</dt>
                <dd>{posts.length}</dd>
                <dt className="text-muted-foreground">Edited posts</dt>
                <dd>{edited}</dd>
                <dt className="text-muted-foreground">Last checked</dt>
                <dd>{formatTime(thread.checkedAt)}</dd>
              </dl>
              {info.notices.map((notice) => (
                <p key={notice.title} className="mt-3 rounded-md bg-muted p-2 text-xs">
                  <strong>{notice.title}.</strong> {notice.body}
                </p>
              ))}
              <a href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer" className="mt-4 flex items-center gap-1 underline">
                View on the forum <ExternalLink className="size-3" aria-hidden />
              </a>
            </TabsContent>
            <TabsContent value="decisions">
              {decisions.length === 0 ? (
                <p className="mt-3 text-muted-foreground">No Decision identified.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {decisions.map(({ post, excerpt }) => (
                    <li key={post.postId}>
                      <a href={`#post-${post.postId}`} className="flex flex-col gap-1 rounded-md border p-2 hover:bg-muted">
                        <span className="flex items-center gap-1.5 font-medium">
                          <Gavel className="size-3.5" aria-hidden /> {post.authorName}, {formatDate(post.postedAt)}
                        </span>
                        <span className="line-clamp-3 text-xs text-muted-foreground">{excerpt}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
            <TabsContent value="cite">
              {(["bbcode", "plain", "markdown"] as const).map((format) => (
                <div key={format} className="mt-3">
                  <p className="mb-1 text-xs font-medium text-muted-foreground uppercase">{format}</p>
                  <pre className="rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{citation[format]}</pre>
                </div>
              ))}
              <Button size="sm" className="mt-3 w-full">Copy BBCode</Button>
            </TabsContent>
          </Tabs>
        </aside>
      </div>
    </div>
  );
}

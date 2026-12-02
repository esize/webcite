// PROTOTYPE D: Focus. Search first, a narrow column and passage-level actions.
import { Bookmark, ExternalLink, Quote, Search } from "lucide-react";
import Link from "next/link";
import { PostBody } from "@/components/content/post-body";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, threadUrl } from "@/content/describe";
import { facts, type ThreadData } from "./data";

const SCOPES = ["Everything", "Acts", "Cases", "Decisions", "Executive Orders"];

export function VariantD({ data }: { data: ThreadData }) {
  const { thread, posts, storedAttachments } = data;
  const { info, summaries } = facts(data);

  return (
    <div data-prototype-variant="D" className="prototype-d min-h-svh">
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-6 py-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm font-semibold tracking-tight">webcite</Link>
            <span className="ml-auto" />
            <ThemeToggle />
          </div>
          <div className="relative">
            <Search className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input placeholder="Search the law, or paste a citation like [2026] FCR 12" className="h-12 rounded-full pl-11 text-base" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SCOPES.map((scope, index) => (
              <Badge key={scope} variant={index === 0 ? "default" : "outline"}>{scope}</Badge>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-6 py-10">
        <nav className="text-xs text-muted-foreground" aria-label="Breadcrumb">
          <Link href="/browse" className="hover:underline">{info.court ?? info.kindLabel}</Link>
          {thread.prefix && <> / {thread.prefix}</>}
        </nav>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-balance">{thread.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatDate(thread.postedAt)} · {posts.length} posts
        </p>

        <div className="mt-10 flex flex-col gap-12">
          {summaries.map(({ post, cards, isDecision }, index) => (
            <section key={post.postId} id={`post-${post.postId}`} className="scroll-mt-6">
              <p className="mb-3 text-xs tracking-wide text-muted-foreground uppercase">
                {isDecision ? "Decision · " : cards[0] ? `${cards[0].title} · ` : ""}
                {post.authorName} · {formatDate(post.postedAt)}
              </p>
              <PostBody
                postId={post.postId}
                message={post.message}
                stored={post.passages}
                isAmendmentMaterial={!info.isCourt && index > 0}
                storedAttachments={storedAttachments}
              />
            </section>
          ))}
        </div>
      </main>

      <div className="fixed right-6 bottom-20 flex flex-col gap-2 rounded-2xl border bg-background p-2 shadow-lg">
        <Button size="sm"><Quote data-icon="inline-start" />Cite</Button>
        <Button size="sm" variant="ghost"><Bookmark data-icon="inline-start" />Save</Button>
        <Button size="sm" variant="ghost" nativeButton={false} render={<a href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer" />}>
          <ExternalLink data-icon="inline-start" />Forum
        </Button>
      </div>
    </div>
  );
}

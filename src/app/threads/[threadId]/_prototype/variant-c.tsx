// PROTOTYPE C: Docket timeline. Each post is an expandable event on a timeline.
import { ChevronDown, ExternalLink, Gavel, Scale } from "lucide-react";
import Link from "next/link";
import { PostBody } from "@/components/content/post-body";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatTime, threadUrl } from "@/content/describe";
import { facts, type PostSummary, type ThreadData } from "./data";

function dotColor(summary: PostSummary) {
  const style = summary.cards[0]?.style;
  return style ? `var(--bb-${style}-border)` : "var(--muted-foreground)";
}

export function VariantC({ data }: { data: ThreadData }) {
  const { thread, posts, storedAttachments } = data;
  const { info, summaries, decisions, edited } = facts(data);
  const outcome = decisions.at(-1);

  const keyFacts = [
    ["Type", info.court ?? info.kindLabel],
    ["Forum status", thread.prefix ?? "None"],
    ["Opened", formatDate(thread.postedAt)],
    ["Last activity", formatDate(thread.lastPostAt)],
    ["Posts", String(posts.length)],
    ["Edited posts", String(edited)],
  ];

  return (
    <div data-prototype-variant="C" className="min-h-svh">
      <header className="border-b bg-muted/40">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 pt-4">
          <Link href="/" className="flex items-center gap-1.5 text-sm font-semibold">
            <Scale className="size-4" aria-hidden /> Webcite
          </Link>
          <Link href="/browse" className="text-sm text-muted-foreground hover:text-foreground">Browse</Link>
          <span className="ml-auto" />
          <ThemeToggle />
        </div>
        <div className="mx-auto max-w-5xl px-6 pt-8 pb-6">
          <div className="flex flex-wrap gap-2">
            <Badge>{info.court ?? info.kindLabel}</Badge>
            {thread.prefix && <Badge variant="outline">{thread.prefix}</Badge>}
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-balance">{thread.title}</h1>
          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
            {keyFacts.map(([label, value]) => (
              <div key={label} className="bg-background px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="truncate text-sm font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span>Checked against the forum {formatTime(thread.checkedAt)}</span>
            <a href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
              View on the forum <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {info.isCourt && (
          <section className="mb-10 rounded-xl border-2 border-[var(--bb-verdict-border)] p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <Gavel className="size-4" aria-hidden /> Outcome
            </h2>
            {outcome ? (
              <p className="mt-2 text-sm">
                {outcome.excerpt}{" "}
                <a href={`#post-${outcome.post.postId}`} className="underline">
                  Read the verdict by {outcome.post.authorName}
                </a>
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">No Decision identified yet.</p>
            )}
          </section>
        )}

        <h2 className="mb-4 text-sm font-medium tracking-wide text-muted-foreground uppercase">
          {info.isCourt ? "Docket" : "Enactment and amendments"}
        </h2>
        <ol className="relative flex flex-col gap-4 border-l-2 border-border pl-6">
          {summaries.map((summary, index) => {
            const { post, cards, isDecision, excerpt } = summary;
            const label = cards[0]?.title ?? (index === 0 && !info.isCourt ? "Enacted text" : "Reply");
            const isOpen = isDecision || (index === 0 && !info.isCourt);
            return (
              <li key={post.postId} id={`post-${post.postId}`} className="relative scroll-mt-6">
                <span
                  className="absolute top-3 -left-[33px] size-4 rounded-full border-4 border-background"
                  style={{ background: dotColor(summary) }}
                  aria-hidden
                />
                <details open={isOpen} className="group rounded-lg border bg-background open:shadow-sm">
                  <summary className="flex cursor-pointer list-none items-start gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{label}</span>
                        {cards.length > 1 && <span className="text-xs text-muted-foreground">+{cards.length - 1} more</span>}
                        {isDecision && <Badge>Decision</Badge>}
                        <span className="text-muted-foreground">{post.authorName} · {formatDate(post.postedAt)}</span>
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground group-open:hidden">{excerpt}</p>
                    </div>
                    <ChevronDown className="mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="border-t px-4 py-4">
                    <PostBody
                      postId={post.postId}
                      message={post.message}
                      stored={post.passages}
                      isAmendmentMaterial={!info.isCourt && index > 0}
                      storedAttachments={storedAttachments}
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasVerdict } from "@/bbcode/decisions";
import { parseBbCode } from "@/bbcode/parse";
import { PostBody } from "@/components/content/post-body";
import { RemovedNotice } from "@/components/content/removed-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { describeThread, formatDate, formatTime, postUrl, threadUrl } from "@/content/describe";
import { type LoadedPost, loadBrowse, loadThread } from "@/content/documents";
import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { VariantA } from "./_prototype/variant-a";
import { VariantB } from "./_prototype/variant-b";
import { VariantC } from "./_prototype/variant-c";
import { VariantD } from "./_prototype/variant-d";
import { VariantE } from "./_prototype/variant-e";
import { VariantF } from "./_prototype/variant-f";

// PROTOTYPE: UI variants, chosen with ?variant=. Delete when one is chosen.
const VARIANTS = [
  { key: "current", name: "Current page" },
  { key: "A", name: "Reading room" },
  { key: "B", name: "Research workbench" },
  { key: "C", name: "Docket timeline" },
  { key: "D", name: "Focus" },
  { key: "E", name: "A + C, text then history" },
  { key: "F", name: "A + C, all on the timeline" },
];

export const metadata: Metadata = { title: "Webcite" };

const AMENDMENTS_FORUM = 2003;

function PostHeader({ post, threadId }: { post: LoadedPost; threadId: number }) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{post.authorName}</span>
      <span>{formatDate(post.postedAt)}</span>
      {post.editedAt && <span>Edited {formatDate(post.editedAt)}</span>}
      {post.versionCount > 1 && (
        <Link className="underline" href={`/posts/${post.postId}/versions/${post.versionId}`}>
          {post.versionCount} saved versions
        </Link>
      )}
      <a
        className="inline-flex items-center gap-1 underline"
        href={postUrl(post.postId)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Forum post <ExternalLink className="size-3" aria-hidden />
      </a>
      <span className="sr-only">in thread {threadId}</span>
    </header>
  );
}

export default async function ThreadPage(props: PageProps<"/threads/[threadId]">) {
  const page = await CurrentThreadPage(props);
  return (
    <>
      {page}
      {process.env.NODE_ENV !== "production" && <PrototypeSwitcher variants={VARIANTS} />}
    </>
  );
}

async function CurrentThreadPage({ params, searchParams }: PageProps<"/threads/[threadId]">) {
  const { threadId: raw } = await params;
  const threadId = Number(raw);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) notFound();

  const result = await loadThread(threadId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;

  const variant = process.env.NODE_ENV === "production" ? undefined : (await searchParams).variant;
  if (variant === "A") return <VariantA data={result} />;
  if (variant === "B") {
    const kind = describeThread(result.thread).kind;
    const related = kind === "single" ? null : await loadBrowse(kind, 1, 60);
    return <VariantB data={result} related={related?.rows ?? []} />;
  }
  if (variant === "C") return <VariantC data={result} />;
  if (variant === "D") return <VariantD data={result} />;
  if (variant === "E") return <VariantE data={result} />;
  if (variant === "F") return <VariantF data={result} />;

  const { thread, posts, storedAttachments } = result;
  const info = describeThread(thread);
  const isLegislative = !info.isCourt && info.kind !== "single";
  const decisions = info.isCourt
    ? posts.filter((post) => hasVerdict(parseBbCode(post.message)))
    : [];
  const isAmendmentMaterial = (post: LoadedPost) =>
    isLegislative && (thread.nodeId === AMENDMENTS_FORUM || post.postId !== thread.firstPostId);
  const [first, ...replies] = posts;
  const sections = isLegislative && first
    ? [
        { title: null, posts: [first] },
        { title: "Amendments and history", posts: replies },
      ]
    : [{ title: info.isCourt ? "Full thread" : null, posts }];

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{info.court ?? info.kindLabel}</Badge>
          {thread.prefix && <Badge variant="outline">Forum status: {thread.prefix}</Badge>}
        </div>
        <h1 className="text-2xl font-semibold text-balance">{thread.title}</h1>
        <p className="text-sm text-muted-foreground">
          Last checked against the forum {formatTime(thread.checkedAt)} ·{" "}
          <a className="underline" href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer">
            View on the forum
          </a>
        </p>
        {info.notices.map((notice) => (
          <Alert key={notice.title}>
            <AlertTitle>{notice.title}</AlertTitle>
            <AlertDescription>{notice.body}</AlertDescription>
          </Alert>
        ))}
      </header>

      {info.isCourt && (
        <section aria-labelledby="decisions" className="flex flex-col gap-2">
          <h2 id="decisions" className="text-lg font-semibold">
            Decisions
          </h2>
          {decisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Decision identified.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {decisions.map((post) => (
                <li key={post.postId}>
                  <a className="underline" href={`#post-${post.postId}`}>
                    Verdict by {post.authorName}, {formatDate(post.postedAt)}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {sections.map((section, index) => (
        <section key={index} className="flex flex-col gap-6">
          {section.title && (
            <>
              <Separator />
              <h2 className="text-lg font-semibold">{section.title}</h2>
            </>
          )}
          {section.title && section.posts.length === 0 && (
            <p className="text-sm text-muted-foreground">No replies.</p>
          )}
          {section.posts.map((post) => (
            <article key={post.postId} id={`post-${post.postId}`} className="flex flex-col gap-3 scroll-mt-20">
              <PostHeader post={post} threadId={thread.threadId} />
              <PostBody
                postId={post.postId}
                message={post.message}
                stored={post.passages}
                isAmendmentMaterial={isAmendmentMaterial(post)}
                storedAttachments={storedAttachments}
              />
            </article>
          ))}
        </section>
      ))}
    </main>
  );
}

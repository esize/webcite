import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PostBody } from "@/components/content/post-body";
import { BackLink } from "@/components/page";
import { RemovedNotice } from "@/components/content/removed-notice";
import { CitationTool } from "@/components/document/citation-tool";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { formatCitation, passageCitation } from "@/content/citations";
import { AMENDMENTS_FORUM, describeThread, formatTime, postUrl } from "@/content/describe";
import { loadVersion } from "@/content/documents";
import { buildPassageMap } from "@/content/passage-map";


const getVersion = cache(loadVersion);

export async function generateMetadata({ params }: PageProps<"/posts/[postId]/versions/[versionId]">): Promise<Metadata> {
  const { postId, versionId } = await params;
  const ids = [Number(postId), Number(versionId)];
  if (!ids.every((id) => Number.isSafeInteger(id) && id > 0)) return { title: "WebCite" };
  const result = await getVersion(ids[0], ids[1]);
  return { title: result.status === "ok" ? `Earlier version · ${result.thread.title} · WebCite` : "WebCite" };
}

export default async function VersionPage({ params }: PageProps<"/posts/[postId]/versions/[versionId]">) {
  const { postId: rawPost, versionId: rawVersion } = await params;
  const postId = Number(rawPost);
  const versionId = Number(rawVersion);
  if (![postId, versionId].every((id) => Number.isSafeInteger(id) && id > 0)) notFound();

  const result = await getVersion(postId, versionId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;

  const { thread, post, version } = result;
  const isCourt = describeThread(thread).isCourt;
  const isFirstPost = post.postId === thread.firstPostId;
  const passages = buildPassageMap(
    [{ postId, position: post.position, message: version.message, passages: result.passages }],
    thread.firstPostId,
  );
  const documentCitation = formatCitation(
    passageCitation(thread.title, isCourt, { postId, postNumber: post.position + 1, label: null, isFirstPost }),
  );

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <Card render={<article />} className="min-w-0 gap-4 overflow-visible px-5 py-6 text-base sm:px-10">
        <BackLink href={`/threads/${thread.threadId}#post-${postId}`}>{thread.title}</BackLink>
        <h1 className="font-serif text-3xl font-semibold text-balance">Post by {post.authorName}</h1>
        <p className="text-sm text-muted-foreground">
          As seen on {formatTime(version.firstSeenAt)}. This is when WebCite saw this text, not when it took effect.
        </p>
        {!result.isLatest && (
          <Alert>
            <AlertTitle>The forum post has changed since this version</AlertTitle>
            <AlertDescription>
              <Link className="underline underline-offset-4" href={`/threads/${thread.threadId}#post-${postId}`}>
                See the latest forum text
              </Link>
            </AlertDescription>
          </Alert>
        )}
        {result.versions.length > 1 && (
          <nav aria-label="Saved versions" className="flex flex-col gap-1 text-sm">
            <h2 className="font-medium">Saved versions</h2>
            <ol className="flex flex-col gap-1">
              {result.versions.map((item, index) => (
                <li key={item.versionId}>
                  {item.versionId === versionId ? (
                    <span aria-current="page" className="font-medium">
                      As seen on {formatTime(item.firstSeenAt)} (shown)
                    </span>
                  ) : (
                    <Link className="underline underline-offset-4" href={`/posts/${postId}/versions/${item.versionId}`}>
                      As seen on {formatTime(item.firstSeenAt)}
                    </Link>
                  )}
                  {index === 0 && " · latest"}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="font-serif text-[1.0625rem] leading-relaxed">
          <PostBody
            postId={postId}
            message={version.message}
            stored={result.passages}
            isAmendmentMaterial={thread.nodeId === AMENDMENTS_FORUM || !isFirstPost}
            internalLinks={result.internalLinks}
          />
        </div>
        <a className="text-sm underline underline-offset-4" href={postUrl(postId)} target="_blank" rel="noopener noreferrer">
          View the post on the forum
        </a>
      </Card>
      <aside className="min-w-0">
        <div className="lg:sticky lg:top-(--sticky-top)">
          <CitationTool
            threadId={thread.threadId}
            title={thread.title}
            isCourt={isCourt}
            document={documentCitation}
            passages={passages}
            hrefBase={`/posts/${postId}/versions/${versionId}`}
            warning={
              result.isLatest
                ? undefined
                : "The forum post has changed since this version. The forum link shows the latest text."
            }
          />
        </div>
      </aside>
    </main>
  );
}

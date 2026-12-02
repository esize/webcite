import Link from "next/link";
import { notFound } from "next/navigation";
import { PostBody } from "@/components/content/post-body";
import { RemovedNotice } from "@/components/content/removed-notice";
import { CitationTool } from "@/components/document/citation-tool";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatCitation, passageCitation } from "@/content/citations";
import { describeThread, formatTime, postUrl } from "@/content/describe";
import { loadVersion } from "@/content/documents";
import { buildPassageMap } from "@/content/passage-map";

const AMENDMENTS_FORUM = 2003;

export default async function VersionPage({ params }: PageProps<"/posts/[postId]/versions/[versionId]">) {
  const { postId: rawPost, versionId: rawVersion } = await params;
  const postId = Number(rawPost);
  const versionId = Number(rawVersion);
  if (![postId, versionId].every((id) => Number.isSafeInteger(id) && id > 0)) notFound();

  const result = await loadVersion(postId, versionId);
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
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <main className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card px-5 py-6 shadow-sm sm:px-10">
        <Link href={`/threads/${thread.threadId}#post-${postId}`} className="text-sm text-muted-foreground hover:underline">
          ← {thread.title}
        </Link>
        <h1 className="font-serif text-2xl font-semibold text-balance">Post by {post.authorName}</h1>
        <p className="text-sm text-muted-foreground">
          As seen on {formatTime(version.firstSeenAt)}. This is when Webcite saw this text, not when it took effect.
        </p>
        {!result.isLatest && (
          <Alert>
            <AlertTitle>The forum post has changed since this version</AlertTitle>
            <AlertDescription>
              <Link className="underline" href={`/threads/${thread.threadId}#post-${postId}`}>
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
                    <Link className="underline" href={`/posts/${postId}/versions/${item.versionId}`}>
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
        <a className="text-sm underline" href={postUrl(postId)} target="_blank" rel="noopener noreferrer">
          View the post on the forum
        </a>
      </main>
      <aside className="min-w-0">
        <div className="lg:sticky lg:top-20">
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
    </div>
  );
}

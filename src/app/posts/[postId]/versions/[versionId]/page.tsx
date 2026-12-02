import Link from "next/link";
import { notFound } from "next/navigation";
import { PostBody } from "@/components/content/post-body";
import { RemovedNotice } from "@/components/content/removed-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatTime, postUrl } from "@/content/describe";
import { loadVersion } from "@/content/documents";

const AMENDMENTS_FORUM = 2003;

export default async function VersionPage({
  params,
}: PageProps<"/posts/[postId]/versions/[versionId]">) {
  const { postId: rawPost, versionId: rawVersion } = await params;
  const postId = Number(rawPost);
  const versionId = Number(rawVersion);
  if (![postId, versionId].every((id) => Number.isSafeInteger(id) && id > 0)) notFound();

  const result = await loadVersion(postId, versionId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;

  const { thread, post, version } = result;
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold text-balance">{thread.title}</h1>
      <p className="text-sm text-muted-foreground">
        Post by {post.authorName}, as seen on {formatTime(version.firstSeenAt)}. This is when
        Webcite saw this text, not when it took effect.
      </p>
      {!result.isLatest && (
        <Alert>
          <AlertTitle>The forum post has changed since this version</AlertTitle>
          <AlertDescription>
            <Link className="underline" href={`/threads/${thread.threadId}#post-${post.postId}`}>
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
      <PostBody
        postId={post.postId}
        message={version.message}
        stored={result.passages}
        isAmendmentMaterial={thread.nodeId === AMENDMENTS_FORUM || post.postId !== thread.firstPostId}
      />
      <a className="text-sm underline" href={postUrl(post.postId)} target="_blank" rel="noopener noreferrer">
        View the post on the forum
      </a>
    </main>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RemovedNotice } from "@/components/content/removed-notice";
import { DocumentLayout, type NavGroup } from "@/components/document/layout";
import {
  AssentBadge,
  Body,
  CaseTimeline,
  CommentGroup,
  EventBody,
  Timeline,
  TimelineItem,
} from "@/components/document/timeline";
import { caseNumber, documentCitation } from "@/content/citations";
import { describeThread, formatDate } from "@/content/describe";
import { countCaseNumber, loadThread } from "@/content/documents";
import { buildPassageMap } from "@/content/passage-map";
import { describePosts, groupEvents, legislativeEvents, outline, type ThreadData } from "@/content/history";

export const metadata: Metadata = { title: "Webcite" };

const AMENDMENTS_FORUM = 2003;

function caseNav(data: ThreadData): NavGroup[] {
  const { summaries } = describePosts(data);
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
}

function Legislation({ data }: { data: ThreadData }) {
  const events = legislativeEvents(data);
  const [first, ...history] = groupEvents(events);
  const enacted = first?.type === "event" ? first.event : undefined;
  const keyEvents = history.flatMap((group) => (group.type === "event" ? [group.event] : []));
  const comments = events.filter((event) => event.kind === "comment").length;
  const isAmendmentThread = data.thread.nodeId === AMENDMENTS_FORUM;

  return (
    <>
      {enacted && (
        <section
          id={`post-${enacted.summary.post.postId}`}
          className="scroll-mt-24 font-serif text-[1.0625rem] leading-relaxed"
        >
          <p className="mb-4 font-sans text-xs text-muted-foreground">
            Latest forum text · posted by {enacted.summary.post.authorName}, {formatDate(enacted.summary.post.postedAt)}
            {enacted.summary.post.versionCount > 1 && (
              <>
                {" · "}
                <a className="underline" href={`/posts/${enacted.summary.post.postId}/versions/${enacted.summary.post.versionId}`}>
                  {enacted.summary.post.versionCount} saved versions
                </a>
              </>
            )}
            {enacted.assent && (
              <>
                {" · "}
                <a href={`#post-${enacted.assent.post.postId}`} className="underline">
                  Assented {formatDate(enacted.assent.post.postedAt)}
                </a>
              </>
            )}
          </p>
          <Body post={enacted.summary.post} data={data} isAmendmentMaterial={isAmendmentThread} />
          {enacted.assent && (
            <div id={`post-${enacted.assent.post.postId}`} className="mt-6 scroll-mt-24 font-sans">
              <Body post={enacted.assent.post} data={data} isAmendmentMaterial={false} />
            </div>
          )}
        </section>
      )}

      {history.length > 0 && (
        <section className="mt-12 border-t pt-8" aria-labelledby="history">
          <h2 id="history" className="mb-1 text-lg font-semibold">
            History
          </h2>
          <p className="mb-5 text-sm text-muted-foreground">
            {keyEvents.length} key events and {comments} comments. Amendments are suggested from their formatting, and are
            never merged into the text above.
          </p>
          <Timeline>
            {history.map((group) =>
              group.type === "comments" ? (
                <CommentGroup key={group.events[0].summary.post.postId} events={group.events} data={data} />
              ) : (
                <TimelineItem
                  key={group.event.summary.post.postId}
                  id={`post-${group.event.summary.post.postId}`}
                  color={group.event.color}
                  title={group.event.label}
                  meta={`${group.event.summary.post.authorName} · ${formatDate(group.event.summary.post.postedAt)}`}
                  badge={<AssentBadge assent={group.event.assent} />}
                  excerpt={group.event.summary.excerpt}
                >
                  <EventBody event={group.event} data={data} />
                </TimelineItem>
              ),
            )}
          </Timeline>
        </section>
      )}
    </>
  );
}

function legislationNav(data: ThreadData): NavGroup[] {
  const groups = groupEvents(legislativeEvents(data)).slice(1);
  return [
    {
      title: "Contents",
      items: outline(data.posts[0]).map((item) => ({ label: item.label, href: `#${item.anchor}`, depth: item.depth })),
    },
    {
      title: "History",
      items: groups.flatMap((group) =>
        group.type === "event"
          ? [
              {
                label: group.event.label,
                href: `#post-${group.event.summary.post.postId}`,
                detail: formatDate(group.event.summary.post.postedAt),
                color: group.event.assent ? "var(--bb-sign-border)" : group.event.color,
              },
            ]
          : [],
      ),
    },
  ].filter((group) => group.items.length > 0);
}

export default async function ThreadPage({ params }: PageProps<"/threads/[threadId]">) {
  const { threadId: raw } = await params;
  const threadId = Number(raw);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) notFound();

  const result = await loadThread(threadId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;

  const isCourt = describeThread(result.thread).isCourt;
  const number = isCourt ? caseNumber(result.thread.title) : null;
  const sharing = number ? await countCaseNumber(number) : 0;

  return (
    <DocumentLayout
      data={result}
      nav={isCourt ? caseNav(result) : legislationNav(result)}
      citations={documentCitation(result.thread)}
      passages={buildPassageMap(result.posts, result.thread.firstPostId)}
      citationWarning={
        sharing > 1
          ? `${sharing} Cases use ${number}. Check that this is the one you mean before citing it.`
          : undefined
      }
    >
      {isCourt ? <CaseTimeline data={result} /> : <Legislation data={result} />}
    </DocumentLayout>
  );
}

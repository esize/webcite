import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CorrectionRow } from "@/admin/corrections";
import { getViewer } from "@/auth/access";
import { AdminPanel, type HistoryItem } from "@/components/admin/admin-panel";
import { PostControls } from "@/components/admin/post-controls";
import { RemovedNotice } from "@/components/content/removed-notice";
import { DocumentLayout, type NavGroup } from "@/components/document/layout";
import {
  type AdminControls,
  AssentBadge,
  Body,
  CaseTimeline,
  CommentGroup,
  EventBody,
  Timeline,
  TimelineItem,
} from "@/components/document/timeline";
import { caseNumber, documentCitation } from "@/content/citations";
import { describeThread, formatDate, formatTime } from "@/content/describe";
import { countCaseNumber, loadThread } from "@/content/documents";
import { officersFor, possibleDecisions, postersIn } from "@/content/officers";
import { groupByRole } from "@/content/participants";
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

function Legislation({ data, admin }: { data: ThreadData; admin?: AdminControls }) {
  const allEvents = legislativeEvents(data);
  // Posts an admin marked as part of the Act's text are shown with it, not in the history.
  const actText = allEvents.filter((event) => event.kind === "act_text");
  const events = allEvents.filter((event) => event.kind !== "act_text");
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
          {actText.map(({ summary: { post } }) => (
            <div key={post.postId} id={`post-${post.postId}`} className="mt-6 scroll-mt-24">
              <p className="mb-2 font-sans text-xs text-muted-foreground">
                Continued in a later post by {post.authorName}, {formatDate(post.postedAt)}
              </p>
              <Body post={post} data={data} isAmendmentMaterial={false} />
              {admin?.(post.postId)}
            </div>
          ))}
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
                <CommentGroup key={group.events[0].summary.post.postId} events={group.events} data={data} admin={admin} />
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
                  <EventBody event={group.event} data={data} admin={admin} />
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
  const groups = groupEvents(legislativeEvents(data).filter((event) => event.kind !== "act_text")).slice(1);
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

function describeCorrection(row: CorrectionRow, data: ThreadData): string {
  const value = row.value as Record<string, unknown>;
  const post = row.postId ? data.posts.find((item) => item.postId === row.postId) : undefined;
  const where = post ? ` (post #${post.position + 1})` : "";
  switch (row.field) {
    case "title":
      return `Title set to “${String(value.title)}”`;
    case "status":
      return value.status ? `Status set to “${String(value.status)}”` : "Status reset to the forum's";
    case "officers":
      return `Judicial Officers set (${(value.officers as unknown[]).length})`;
    case "participants":
      return `Participants set (${(value.participants as unknown[]).length})`;
    case "decision":
      return `${value.isDecision ? "Marked as a Decision" : "Marked as not a Decision"}${where}`;
    case "post_role":
      return `Marked as ${String(value.role).replace("_", " ")}${where}`;
  }
}

function historyItems(data: ThreadData): HistoryItem[] {
  return data.corrections.history
    .toReversed()
    .map((row) => {
      const post = row.postId ? data.posts.find((item) => item.postId === row.postId) : undefined;
      const titleChanged = row.field === "title" && (row.value as { forumTitle?: string }).forumTitle !== data.thread.forumTitle;
      return {
        correctionId: row.correctionId,
        summary: describeCorrection(row, data),
        by: row.createdByName,
        at: formatTime(row.createdAt),
        isReverted: row.revertedAt !== null,
        // The forum text changed after the Correction, so an admin should check it again.
        isStale: titleChanged || (post !== undefined && post.firstSeenAt > row.createdAt),
      };
    });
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
  const [sharing, viewer] = await Promise.all([number ? countCaseNumber(number) : 0, getViewer()]);
  const canEdit = viewer.status === "reader" && viewer.canEdit;
  const isAdminWithoutMfa = viewer.status === "reader" && viewer.isAdmin && !viewer.canEdit;

  const { summaries } = describePosts(result);
  const officers = officersFor(result.corrections, summaries);
  const participantGroups = groupByRole(result.corrections.participants ?? []);
  const suggested = canEdit ? possibleDecisions(result.corrections, summaries) : new Set<number>();
  const admin: AdminControls | undefined = canEdit
    ? (postId) =>
        isCourt ? (
          <PostControls
            threadId={threadId}
            postId={postId}
            kind="case"
            decision={result.corrections.decisions.get(postId)}
            isSuggested={suggested.has(postId)}
          />
        ) : (
          <PostControls threadId={threadId} postId={postId} kind="legislation" role={result.corrections.postRoles.get(postId)} />
        )
    : undefined;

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
      sidebar={
        <>
          {result.corrections.status && (
            <p className="rounded-xl border bg-card p-4 text-sm shadow-sm">
              <span className="font-medium">Status:</span> {result.corrections.status.status}
              <span className="block text-xs text-muted-foreground">Set by an admin. The forum status is shown above.</span>
            </p>
          )}
          {isCourt && (
            <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="officers">
              <h2 id="officers" className="font-semibold">
                Judicial Officers
              </h2>
              {officers.officers.length === 0 ? (
                <p className="mt-1 text-muted-foreground">None identified.</p>
              ) : (
                <ul className="mt-1">
                  {officers.officers.map((officer, index) => (
                    <li key={index}>
                      {officer.name}
                      {officers.isSuggested && <span className="text-muted-foreground"> (suggested)</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {isCourt && participantGroups.length > 0 && (
            <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="participants">
              <h2 id="participants" className="font-semibold">
                Participants
              </h2>
              <dl className="mt-1 flex flex-col gap-1.5">
                {participantGroups.map((group) => (
                  <div key={group.role}>
                    <dt className="text-xs text-muted-foreground">{group.role}</dt>
                    <dd>{group.people.map((person) => person.name).join(", ")}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {isAdminWithoutMfa && (
            <p className="rounded-xl border border-dashed bg-card p-4 text-sm">
              Turn on two-factor login in Discord, then sign in again, to make admin changes.
            </p>
          )}
          {canEdit && (
            <AdminPanel
              threadId={threadId}
              title={result.thread.title}
              forumTitle={result.thread.forumTitle}
              status={result.corrections.status?.status ?? ""}
              isCourt={isCourt}
              officers={result.corrections.officers}
              suggestedOfficers={officersFor({ ...result.corrections, officers: undefined }, summaries).officers}
              posters={postersIn(summaries)}
              participants={result.corrections.participants ?? []}
              history={historyItems(result)}
            />
          )}
        </>
      }
    >
      {isCourt ? <CaseTimeline data={result} admin={admin} /> : <Legislation data={result} admin={admin} />}
    </DocumentLayout>
  );
}

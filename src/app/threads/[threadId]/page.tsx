import type { Metadata } from "next";
import { cache } from "react";
import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CorrectionRow } from "@/admin/corrections";
import { getViewer } from "@/auth/access";
import { AdminPanel, type HistoryItem } from "@/components/admin/admin-panel";
import { FilingControls } from "@/components/admin/filing-controls";
import { ClaimsSection } from "@/components/document/claims";
import { CaseNumberLink } from "@/components/document/cited-list";
import { CitedByPanel } from "@/components/document/cited-by";
import { loadAmendedBy, loadCitingDocuments, loadDocuments, loadDocumentsCited } from "@/content/citator";
import { AmendedByPanel, AmendsPanel } from "@/components/document/amendments-panel";
import { readCitation } from "@/content/claims";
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
import { AMENDMENTS_FORUM, describeThread, formatDate, formatTime, postUrl, threadUrl } from "@/content/describe";
import { countCaseNumber, loadAppeals, loadThread, resolveCaseNumbers, resolveCitations } from "@/content/documents";
import { officersFor, possibleDecisions, postersIn } from "@/content/officers";
import { groupByRole } from "@/content/participants";
import { CASE_TYPES, type CaseDescription, outcomeLabel } from "@/content/cases";
import { filingLabel } from "@/content/filings";
import { isRequest } from "@/content/links";
import { buildPassageMap } from "@/content/passage-map";
import { describeCaseData, describePosts, groupEvents, legislativeEvents, outline, type ThreadData } from "@/content/history";

const getThread = cache(loadThread);

export async function generateMetadata({ params }: PageProps<"/threads/[threadId]">): Promise<Metadata> {
  const threadId = Number((await params).threadId);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) return { title: "Webcite" };
  const result = await getThread(threadId);
  // A removed document's title isn't shown anywhere, including the tab.
  return { title: result.status === "ok" ? `${result.thread.title} · Webcite` : "Webcite" };
}


function caseNav(data: ThreadData, caseInfo: CaseDescription): NavGroup[] {
  const { summaries } = describePosts(data);
  return [
    {
      title: "Docket",
      items: summaries.map(({ post, cards, isDecision }) => ({
        label: filingLabel(caseInfo.filings.get(post.postId) ?? { type: "other", detail: null }),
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
                <a className="underline underline-offset-4" href={`/posts/${enacted.summary.post.postId}/versions/${enacted.summary.post.versionId}`}>
                  {enacted.summary.post.versionCount} saved versions
                </a>
              </>
            )}
            {enacted.assent && (
              <>
                {" · "}
                <a href={`#post-${enacted.assent.post.postId}`} className="underline underline-offset-4">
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
      return `Title set to "${String(value.title)}"`;
    case "status":
      return value.status ? `Status set to "${String(value.status)}"` : "Status reset to the forum's";
    case "officers":
      return `Judicial Officers set (${(value.officers as unknown[]).length})`;
    case "participants":
      return `Participants set (${(value.participants as unknown[]).length})`;
    case "case_type":
      return `Case type set to ${String(value.caseType)}`;
    case "filing_type":
      return `Filing type set to ${String(value.detail ?? value.type)}${where}`;
    case "appeal_of":
      return value.threadId ? `Marked as an appeal of thread #${String(value.threadId)}` : "Marked as not an appeal of any Case";
    case "outcome":
      return `Outcome set to ${String(value.outcome)}`;
    case "answers":
      return value.postId ? `Linked to the request it answers${where}` : `Marked as answering no request${where}`;
    case "decision":
      return `${value.isDecision ? "Marked as a Decision" : "Marked as not a Decision"}${where}`;
    case "post_role":
      return `Marked as ${String(value.role).replace("_", " ")}${where}`;
    case "amends":
      return `Amends list set (${(value.threadIds as unknown[]).length})`;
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

  const result = await getThread(threadId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;

  const isCourt = describeThread(result.thread).isCourt;
  const number = isCourt ? caseNumber(result.thread.title) : null;
  const [sharing, viewer] = await Promise.all([number ? countCaseNumber(number) : 0, getViewer()]);
  const canEdit = viewer.status === "reader" && viewer.canEdit;
  const isAdminWithoutMfa = viewer.status === "reader" && viewer.isAdmin && !viewer.canEdit;

  const { summaries } = describePosts(result);
  const officers = officersFor(result.corrections, summaries);
  const officerIds = new Set(officers.officers.flatMap((officer) => (officer.forumUserId ? [officer.forumUserId] : [])));
  const caseInfo = isCourt ? describeCaseData(result, officerIds) : undefined;
  const participantGroups = groupByRole(caseInfo?.participants ?? []);
  const citedLinks = [
    ...(caseInfo?.claims?.claims.flatMap((claim) => claim.citations) ?? []),
    ...[...(caseInfo?.cited.values() ?? [])].flatMap((found) => found.links),
  ];
  const citedNumbers = [
    ...[...(caseInfo?.cited.values() ?? [])].flatMap((found) => found.caseNumbers),
    ...(caseInfo?.appealOf?.caseNumber ? [caseInfo.appealOf.caseNumber] : []),
  ];
  const appealTarget = caseInfo?.appealOf;
  const appealLink = appealTarget?.threadId
    ? [readCitation(threadUrl(appealTarget.threadId), "")]
    : appealTarget?.postId
      ? [readCitation(postUrl(appealTarget.postId), "")]
      : [];
  const isAmendmentBill = result.thread.nodeId === AMENDMENTS_FORUM;
  const amendsCorrection = isAmendmentBill ? result.corrections.amends : undefined;
  const [resolvedLinks, resolvedNumbers, appeals, citingDocuments, detectedAmends, correctedAmends] = await Promise.all([
    resolveCitations([...citedLinks, ...appealLink]),
    resolveCaseNumbers([...new Set(citedNumbers)]),
    caseInfo ? loadAppeals(threadId, result.thread.title) : [],
    loadCitingDocuments(threadId, result.thread.title),
    isAmendmentBill ? loadDocumentsCited(threadId) : [],
    amendsCorrection ? loadDocuments(amendsCorrection) : [],
  ]);
  const amended = amendsCorrection ? correctedAmends : detectedAmends;
  const amendedBy = isCourt ? [] : await loadAmendedBy(threadId, citingDocuments);
  const resolved = { links: resolvedLinks, caseNumbers: resolvedNumbers, internalLinks: result.internalLinks };
  const appealOf = appealLink[0] ? resolvedLinks.get(appealLink[0].url) : undefined;
  const appealOfMatches = !appealOf && caseInfo?.appealOf?.caseNumber ? resolvedNumbers.get(caseInfo.appealOf.caseNumber) : undefined;
  const exhibitIndex = caseInfo
    ? result.posts.flatMap((post) => (caseInfo.exhibits.get(post.postId) ?? []).map((exhibit) => ({ ...exhibit, postId: post.postId })))
    : [];
  const suggested = canEdit ? possibleDecisions(result.corrections, summaries) : new Set<number>();
  // Motions and objections in order, so each post can be linked to an earlier one.
  const requestPosts = caseInfo ? result.posts.filter((post) => isRequest(caseInfo.filings.get(post.postId)!)) : [];
  const requestOptions = requestPosts.map((post) => ({
    postId: post.postId,
    label: `${filingLabel(caseInfo!.filings.get(post.postId)!)} · ${post.authorName} · ${formatDate(post.postedAt)}`,
  }));
  const positions = new Map(result.posts.map((post) => [post.postId, post.position]));
  const requestsBefore = (postId: number) => requestPosts.filter((post) => post.position < positions.get(postId)!).length;
  const admin: AdminControls | undefined = canEdit
    ? (postId) =>
        caseInfo ? (
          <>
            <PostControls
              threadId={threadId}
              postId={postId}
              kind="case"
              decision={result.corrections.decisions.get(postId)}
              isSuggested={suggested.has(postId)}
            />
            <FilingControls
              threadId={threadId}
              postId={postId}
              filing={caseInfo.filings.get(postId)!}
              requests={requestOptions.slice(0, requestsBefore(postId))}
              answers={result.corrections.answers.has(postId) ? result.corrections.answers.get(postId) : undefined}
              detectedAnswer={caseInfo.detectedAnswers.get(postId)}
            />
          </>
        ) : (
          <PostControls threadId={threadId} postId={postId} kind="legislation" role={result.corrections.postRoles.get(postId)} />
        )
    : undefined;

  return (
    <DocumentLayout
      data={result}
      nav={caseInfo ? caseNav(result, caseInfo) : legislationNav(result)}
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
          {caseInfo && (
            <section className="rounded-xl border bg-card p-4 text-sm shadow-sm" aria-labelledby="case-details">
              <h2 id="case-details" className="font-semibold">
                Case details
              </h2>
              <dl className="mt-1 flex flex-col gap-1.5">
                <div>
                  <dt className="text-xs text-muted-foreground">Type</dt>
                  <dd>{CASE_TYPES[caseInfo.caseType]}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Outcome</dt>
                  <dd>{outcomeLabel(caseInfo.outcome, caseInfo.caseType)}</dd>
                </div>
                {caseInfo.awards.length > 0 && (
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      Ordered in the{" "}
                      <a href={`#post-${caseInfo.decisionPostId}`} className="underline underline-offset-4">
                        Decision
                      </a>
                    </dt>
                    <dd>
                      <ul className="flex list-disc flex-col gap-0.5 pl-4">
                        {caseInfo.awards.map((award) => (
                          <li key={award}>{award}</li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
                {(
                  [
                    ["Filed", caseInfo.filedAt],
                    ["Decided", caseInfo.decidedAt],
                    ["Closed", caseInfo.closedAt],
                  ] as const
                ).map(([label, date]) =>
                  date ? (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd>{formatDate(date)}</dd>
                    </div>
                  ) : null,
                )}
                {caseInfo.appealOf && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Appeal of</dt>
                    <dd>
                      {appealOf ? (
                        <Link href={`/threads/${appealOf.threadId}`} className="underline underline-offset-4">
                          {appealOf.title}
                        </Link>
                      ) : caseInfo.appealOf.caseNumber ? (
                        <CaseNumberLink number={caseInfo.appealOf.caseNumber} matches={appealOfMatches} />
                      ) : (
                        "A Case Webcite doesn't have"
                      )}
                    </dd>
                  </div>
                )}
                {appeals.length > 0 && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Appeals</dt>
                    <dd className="flex flex-col">
                      {appeals.map((appeal) => (
                        <Link key={appeal.threadId} href={`/threads/${appeal.threadId}`} className="underline underline-offset-4">
                          {appeal.title}
                        </Link>
                      ))}
                    </dd>
                  </div>
                )}
                {participantGroups.map((group) => (
                  <div key={group.role}>
                    <dt className="text-xs text-muted-foreground">{group.role}</dt>
                    <dd>{group.people.map((person) => person.name).join(", ")}</dd>
                  </div>
                ))}
              </dl>
              {!result.corrections.participants && participantGroups.length > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">People and roles were detected from the filings.</p>
              )}
            </section>
          )}
          <AmendsPanel documents={amended} isCorrected={amendsCorrection !== undefined} />
          <AmendedByPanel amendments={amendedBy} />
          <CitedByPanel threadId={threadId} documents={citingDocuments} isShared={sharing > 1} />
          {exhibitIndex.length > 0 && (
            <details className="rounded-xl border bg-card p-4 text-sm shadow-sm">
              <summary className="cursor-pointer font-medium">Exhibits ({exhibitIndex.length})</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {exhibitIndex.map((exhibit) => (
                  <li key={`${exhibit.postId}-${exhibit.label}`}>
                    <a href={`#post-${exhibit.postId}`} className="underline underline-offset-4">
                      {exhibit.label}
                    </a>
                    {exhibit.description && <span className="text-muted-foreground"> · {exhibit.description}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {isAdminWithoutMfa && (
            <Alert>
              <ShieldAlert />
              <AlertTitle>Two-factor login needed</AlertTitle>
              <AlertDescription>Turn on two-factor login in Discord, then sign in again, to make admin changes.</AlertDescription>
            </Alert>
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
              participants={result.corrections.participants ?? caseInfo?.detectedParticipants ?? []}
              caseType={caseInfo?.caseType}
              detectedCaseType={caseInfo?.detectedCaseType}
              appealOf={
                caseInfo?.caseType === "appeal"
                  ? { threadId: appealOf?.threadId ?? caseInfo.appealOf?.threadId ?? null, isCorrected: caseInfo.isAppealOfCorrected }
                  : undefined
              }
              outcome={
                caseInfo && {
                  value: caseInfo.outcome,
                  detected: caseInfo.detectedOutcome,
                  isCorrected: caseInfo.isOutcomeCorrected,
                }
              }
              isCaseTypeCorrected={caseInfo?.isCaseTypeCorrected ?? false}
              amends={
                isAmendmentBill
                  ? {
                      selected: amended.map((document) => document.threadId),
                      options: [...detectedAmends, ...correctedAmends.filter((document) => !detectedAmends.some((found) => found.threadId === document.threadId))],
                      isCorrected: amendsCorrection !== undefined,
                    }
                  : undefined
              }
              history={historyItems(result)}
            />
          )}
        </>
      }
    >
      {caseInfo ? (
        <CaseTimeline
          data={result}
          caseInfo={caseInfo}
          claims={caseInfo.claims && <ClaimsSection claims={caseInfo.claims} resolved={resolvedLinks} internalLinks={result.internalLinks} />}
          resolved={resolved}
          admin={admin}
        />
      ) : (
        <Legislation data={result} admin={admin} />
      )}
    </DocumentLayout>
  );
}

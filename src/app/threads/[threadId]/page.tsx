import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { cache } from "react";
import type { CorrectionRow } from "@/admin/corrections";
import { getViewer } from "@/auth/access";
import { AdminBar, AdminBarLocked, type CheckItem, type HistoryItem } from "@/components/admin/admin-bar";
import { AmendsEditor } from "@/components/admin/amends-editor";
import { EDIT_COOKIE } from "@/components/admin/edit-cookie";
import { EditModeProvider, EditOnly, EditSwap } from "@/components/admin/edit-mode";
import { EditableHeading } from "@/components/admin/editable-heading";
import { FilingControls } from "@/components/admin/filing-controls";
import { CaseDetails } from "@/components/document/case-details";
import { Panel } from "@/components/document/panel";
import { Card, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { caseNumber, documentTarget } from "@/content/citations";
import { AMENDMENTS_FORUM, describeThread, formatDate, formatTime, postUrl, threadUrl } from "@/content/describe";
import { countCaseNumber, loadAppeals, loadThread, resolveCaseNumbers, resolveCitations } from "@/content/documents";
import { isCourtRole } from "@/content/roles";
import { type PersonRef, personForAuthor } from "@/content/people";
import type { Holder } from "@/components/admin/roles-editor";
import { possibleDecisions } from "@/content/officers";
import { type CaseDescription, courtForumIds } from "@/content/cases";
import { filingLabel } from "@/content/filings";
import { isRequest } from "@/content/links";
import { buildPassageMap } from "@/content/passage-map";
import { otherShortTitles } from "@/content/short-titles";
import { describeCaseData, describePosts, groupEvents, legislativeEvents, outline, type ThreadData } from "@/content/history";

const getThread = cache(loadThread);

export async function generateMetadata({ params }: PageProps<"/threads/[threadId]">): Promise<Metadata> {
  const threadId = Number((await params).threadId);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) return {};
  const result = await getThread(threadId);
  // A removed document's title isn't shown anywhere, including the tab.
  return result.status === "ok" ? { title: result.thread.title } : {};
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
                  admin={admin?.(group.event.summary.post.postId, true)}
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

const holderOf = (person: PersonRef): Holder => ({ personId: person.personId, displayName: person.displayName, kind: person.kind });

/** The Roles editor's starting rows: everyone's Roles, then posters who hold none. */
function roleRows(data: ThreadData, caseInfo: CaseDescription) {
  const roles = caseInfo.roles.map((item) => ({ person: item.person && holderOf(item.person), name: item.name, role: item.role }));
  const listed = new Set(caseInfo.roles.flatMap((item) => (item.person ? [item.person.personId] : [])));
  const posters = new Map<number, Holder>();
  for (const post of data.posts) {
    const person = personForAuthor(data.people, post);
    if (person && !listed.has(person.personId)) posters.set(person.personId, holderOf(person));
  }
  return { roles, posters: [...posters.values()] };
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
    case "roles":
      return `People set (${(value.roles as unknown[]).length})`;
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
    case "short_titles":
      return (value.titles as string[]).length ? `Short Titles set to ${(value.titles as string[]).join(", ")}` : "Short Titles removed";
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
  const caseInfo = isCourt ? describeCaseData(result) : undefined;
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
  const suggested =
    canEdit && caseInfo?.isRolesCorrected ? possibleDecisions(result.corrections, summaries, courtForumIds(caseInfo.roles)) : new Set<number>();
  // Motions and objections in order, so each post can be linked to an earlier one.
  const requestPosts = caseInfo ? result.posts.filter((post) => isRequest(caseInfo.filings.get(post.postId)!)) : [];
  const requestOptions = requestPosts.map((post) => ({
    postId: post.postId,
    label: `${filingLabel(caseInfo!.filings.get(post.postId)!)} · ${post.authorName} · ${formatDate(post.postedAt)}`,
  }));
  const positions = new Map(result.posts.map((post) => [post.postId, post.position]));
  const requestsBefore = (postId: number) => requestPosts.filter((post) => post.position < positions.get(postId)!).length;
  const admin: AdminControls | undefined = canEdit
    ? (postId, isAttached) =>
        caseInfo ? (
          <EditOnly>
            <div
              data-admin-strip
              className="flex flex-col gap-2 rounded-b-lg border border-t-0 border-dashed bg-muted/40 px-3 py-2"
            >
              <FilingControls
                threadId={threadId}
                postId={postId}
                filing={caseInfo.filings.get(postId)!}
                requests={requestOptions.slice(0, requestsBefore(postId))}
                answers={result.corrections.answers.has(postId) ? result.corrections.answers.get(postId) : undefined}
                detectedAnswer={caseInfo.detectedAnswers.get(postId)}
              />
              <PostControls
                threadId={threadId}
                postId={postId}
                kind="case"
                decision={result.corrections.decisions.get(postId)}
                isSuggested={suggested.has(postId)}
              />
            </div>
          </EditOnly>
        ) : (
          <EditOnly>
            <div
              data-admin-strip={isAttached || undefined}
              className={
                isAttached
                  ? "rounded-b-lg border border-t-0 border-dashed bg-muted/40 px-3 py-2"
                  : "mt-3 rounded-lg border border-dashed bg-muted/40 px-3 py-2"
              }
            >
              <PostControls threadId={threadId} postId={postId} kind="legislation" role={result.corrections.postRoles.get(postId)} />
            </div>
          </EditOnly>
        )
    : undefined;

  const history = canEdit ? historyItems(result) : [];
  const { decisions } = describePosts(result);
  const verdict = decisions.at(-1);
  const unlinked = caseInfo?.roles.filter((item) => !item.person) ?? [];
  const checks: CheckItem[] = canEdit
    ? [
        ...result.posts
          .filter((post) => suggested.has(post.postId))
          .map((post) => ({ label: `Post #${post.position + 1} by ${post.authorName} may be a Decision`, href: `#post-${post.postId}` })),
        ...(caseInfo && !verdict && /dismissed|adjourned|denied|granted|accepted|closed/i.test(result.thread.prefix ?? "")
          ? [{ label: "Looks closed, but no Decision was found", href: "#case-details" }]
          : []),
        ...(caseInfo && !caseInfo.isRolesCorrected && caseInfo.roles.length > 0
          ? [{ label: "People and Roles were detected from the filings", href: "#people" }]
          : []),
        ...(caseInfo && !caseInfo.roles.some((item) => isCourtRole(item.role))
          ? [{ label: "No Judicial Officers identified", href: "#people" }]
          : []),
        ...(unlinked.length > 0
          ? [{ label: `Not linked to a Person: ${[...new Set(unlinked.map((item) => item.name))].join(", ")}`, href: "#people" }]
          : []),
        ...(caseInfo?.caseType === "appeal" && !appealOf ? [{ label: "The Case this appeals isn't linked", href: "#appeal-of" }] : []),
        ...(isAmendmentBill && !amendsCorrection && amended.length > 0 ? [{ label: "What this bill amends was found from links", href: "#amends" }] : []),
        ...(history.some((item) => item.isStale && !item.isReverted)
          ? [{ label: "The forum text changed after an admin change. See History." }]
          : []),
      ]
    : [];
  const isEditing = canEdit && (await cookies()).get(EDIT_COOKIE)?.value === "1";

  const amendsView = <AmendsPanel documents={amended} isCorrected={amendsCorrection !== undefined} />;
  const page = (
    <DocumentLayout
      data={result}
      nav={caseInfo ? caseNav(result, caseInfo) : legislationNav(result)}
      citation={documentTarget(result.thread)}
      passages={buildPassageMap(result.posts, result.thread.firstPostId)}
      citationWarning={
        sharing > 1
          ? `${sharing} Cases use ${number}. Check that this is the one you mean before citing it.`
          : undefined
      }
      status={result.corrections.status?.status}
      adminBar={
        canEdit ? <AdminBar threadId={threadId} checks={checks} history={history} /> : isAdminWithoutMfa ? <AdminBarLocked /> : undefined
      }
      heading={
        canEdit ? (
          <EditableHeading
            threadId={threadId}
            kicker={describeThread(result.thread).court ?? describeThread(result.thread).kindLabel}
            title={result.thread.title}
            forumTitle={result.thread.forumTitle}
            status={result.corrections.status?.status ?? ""}
            forumStatus={result.thread.prefix}
            alsoCitedAs={otherShortTitles(result.thread.shortTitles.current, result.thread.title)}
            shortTitles={
              isCourt ? undefined : { ...result.thread.shortTitles, isCorrected: result.corrections.shortTitles !== undefined }
            }
          />
        ) : undefined
      }
      sidebar={
        <>
          {canEdit && isAmendmentBill ? (
            <EditSwap
              view={amendsView}
              edit={
                <Panel id="amends" title="Amends" className="border border-dashed ring-0">
                  <AmendsEditor
                    threadId={threadId}
                    selected={amended.map((document) => document.threadId)}
                    options={[
                      ...detectedAmends,
                      ...correctedAmends.filter((document) => !detectedAmends.some((found) => found.threadId === document.threadId)),
                    ]}
                    isCorrected={amendsCorrection !== undefined}
                  />
                </Panel>
              }
            />
          ) : (
            amendsView
          )}
          <AmendedByPanel amendments={amendedBy} />
          <CitedByPanel threadId={threadId} documents={citingDocuments} isShared={sharing > 1} />
          {exhibitIndex.length > 0 && (
            <Collapsible render={<Card className="group gap-2" />}>
              <CardHeader>
                <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  Exhibits ({exhibitIndex.length})
                  <ChevronDown className="size-4 transition-transform group-data-open:rotate-180" aria-hidden />
                </CollapsibleTrigger>
              </CardHeader>
              <CollapsibleContent render={<ul />} className="flex flex-col gap-1 px-(--card-spacing)">
                {exhibitIndex.map((exhibit) => (
                  <li key={`${exhibit.postId}-${exhibit.label}`}>
                    <a href={`#post-${exhibit.postId}`} className="underline underline-offset-4">
                      {exhibit.label}
                    </a>
                    {exhibit.description && <span className="text-muted-foreground"> · {exhibit.description}</span>}
                  </li>
                ))}
              </CollapsibleContent>
            </Collapsible>
          )}
        </>
      }
    >
      {caseInfo ? (
        <CaseTimeline
          data={result}
          caseInfo={caseInfo}
          details={
            <CaseDetails
              caseInfo={caseInfo}
              verdict={verdict}
              appealOf={
                appealOf ? (
                  <Link href={`/threads/${appealOf.threadId}`} className="underline underline-offset-4">
                    {appealOf.title}
                  </Link>
                ) : caseInfo.appealOf?.caseNumber ? (
                  <CaseNumberLink number={caseInfo.appealOf.caseNumber} matches={appealOfMatches} />
                ) : (
                  "A Case WebCite doesn't have"
                )
              }
              appeals={appeals}
              admin={
                canEdit
                  ? {
                      threadId,
                      appealOf:
                        caseInfo.caseType === "appeal"
                          ? { current: appealOf?.threadId ?? caseInfo.appealOf?.threadId ?? null, isCorrected: caseInfo.isAppealOfCorrected }
                          : null,
                      ...roleRows(result, caseInfo),
                    }
                  : undefined
              }
            />
          }
          claims={caseInfo.claims && <ClaimsSection claims={caseInfo.claims} resolved={resolvedLinks} internalLinks={result.internalLinks} />}
          resolved={resolved}
          admin={admin}
        />
      ) : (
        <Legislation data={result} admin={admin} />
      )}
    </DocumentLayout>
  );
  return canEdit ? <EditModeProvider initial={isEditing}>{page}</EditModeProvider> : page;
}

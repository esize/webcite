import { ChevronDown, MessagesSquare, ScrollText } from "lucide-react";
import { NewDraftButton } from "@/components/new-draft-menu";
import type { ReactNode } from "react";
import { segment } from "@/bbcode/segment";
import { type CaseExhibit, Segments } from "@/components/bbcode/render";
import { PostBody } from "@/components/content/post-body";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { type CaseDescription, type Side, sideNames } from "@/content/cases";
import { describeThread, formatDate, postUrl } from "@/content/describe";
import { findExhibits } from "@/content/exhibits";
import { filingLabel } from "@/content/filings";
import { CitedList, type ResolvedCited } from "./cited-list";
import type { LoadedPost } from "@/content/documents";
import { describePosts, type ThreadData } from "@/content/history";

type BodyProps = { post: LoadedPost; data: ThreadData; isAmendmentMaterial: boolean };

const exhibitsByThread = new WeakMap<ThreadData, ReadonlyMap<string, CaseExhibit>>();

/** A Case's exhibits, rendered once for the hover cards on every mention of them. */
function caseExhibits(data: ThreadData): ReadonlyMap<string, CaseExhibit> | undefined {
  if (!describeThread(data.thread).isCourt) return undefined;
  const cached = exhibitsByThread.get(data);
  if (cached) return cached;
  const exhibits = new Map<string, CaseExhibit>();
  for (const exhibit of findExhibits(data.posts).values()) {
    exhibits.set(exhibit.label, {
      title: exhibit.title,
      source: `Post #${exhibit.postNumber}`,
      content: (
        <Segments
          segments={segment(exhibit.nodes)}
          context={{
            isAmendmentMaterial: false,
            postUrl: postUrl(exhibit.postId),
            anchorFor: () => undefined,
            attachmentFiles: data.attachmentFiles,
          }}
        />
      ),
    });
  }
  exhibitsByThread.set(data, exhibits);
  return exhibits;
}

export function Body({ post, data, isAmendmentMaterial }: BodyProps) {
  return (
    <PostBody
      postId={post.postId}
      message={post.message}
      stored={post.passages}
      isAmendmentMaterial={isAmendmentMaterial}
      attachmentFiles={data.attachmentFiles}
      internalLinks={data.internalLinks}
      exhibits={caseExhibits(data)}
    />
  );
}

export function TimelineItem({
  id,
  color,
  title,
  meta,
  excerpt,
  isOpen,
  badge,
  admin,
  children,
}: {
  id?: string;
  color: string;
  title: ReactNode;
  meta: ReactNode;
  excerpt?: string;
  isOpen?: boolean;
  badge?: ReactNode;
  /** Admin controls, attached under the entry so they show even while it is closed. */
  admin?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li id={id} className="group/entry relative scroll-mt-24">
      <span
        className="absolute top-3.5 -left-[31px] size-3.5 rounded-full border-[3px] border-background ring-1 ring-border"
        style={{ background: color }}
        aria-hidden
      />
      <Collapsible
        defaultOpen={isOpen}
        className="group rounded-lg border bg-card data-open:shadow-sm group-has-[[data-admin-strip]]/entry:rounded-b-none"
      >
        <CollapsibleTrigger className="flex w-full cursor-pointer items-start gap-3 rounded-lg p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="block min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">{title}</span>
              {badge}
              <span className="text-muted-foreground">{meta}</span>
            </span>
            {excerpt && <span className="mt-1 line-clamp-2 text-sm text-muted-foreground group-data-open:hidden">{excerpt}</span>}
          </span>
          <ChevronDown className="mt-0.5 size-4 shrink-0 transition-transform group-data-open:rotate-180" aria-hidden />
        </CollapsibleTrigger>
        <CollapsibleContent hiddenUntilFound className="border-t px-4 py-4">
          {children}
        </CollapsibleContent>
      </Collapsible>
      {admin}
    </li>
  );
}

export const Timeline = ({ children }: { children: ReactNode }) => (
  <ol className="relative ml-2 flex flex-col gap-3 border-l-2 border-border pl-6">{children}</ol>
);

/** A Case's Outcome, then every post as an event on the docket. */
/** Admin controls for a post: attached under its docket or history entry, or on their own inside a body. */
export type AdminControls = (postId: number, isAttached?: boolean) => ReactNode;

export function sideLabel(caseInfo: CaseDescription, side: Side | null) {
  if (side === "plaintiff" || side === "defendant") return sideNames(caseInfo.caseType)[side];
  if (side === "court") return "Court";
  return side === "other" ? "Other" : null;
}

const POSITIVE_RESULTS = new Set(["Granted", "Sustained"]);

function ResultBadge({ result }: { result: string }) {
  const border = POSITIVE_RESULTS.has(result) ? "border-[var(--bb-approve-border)]" : "border-[var(--bb-deny-border)]";
  return (
    <Badge variant="outline" className={border}>
      {result}
    </Badge>
  );
}

/** For a motion or objection, the responses and Orders that answer it; for those, what they answer. */
function Connections({
  postId,
  data,
  caseInfo,
  resolved,
}: {
  postId: number;
  data: ThreadData;
  caseInfo: CaseDescription;
  resolved: ResolvedCited;
}) {
  const byId = new Map(data.posts.map((post) => [post.postId, post]));
  const describe = (id: number) => {
    const post = byId.get(id)!;
    return `${filingLabel(caseInfo.filings.get(id)!)} · ${post.authorName} · ${formatDate(post.postedAt)}`;
  };
  const answered = caseInfo.links.answers.get(postId);
  const replies = [...caseInfo.links.answers].filter(([, target]) => target === postId).map(([reply]) => reply);
  const cited = caseInfo.cited.get(postId);
  const exhibits = caseInfo.exhibits.get(postId);
  const hasCited = Boolean(cited?.links.length || cited?.caseNumbers.length || exhibits?.length);
  if (answered === undefined && replies.length === 0 && !hasCited) return null;

  return (
    <div className="mt-4 flex flex-col gap-1 border-t pt-3 font-sans text-xs">
      <CitedList cited={cited} exhibits={exhibits} resolved={resolved} />
      {answered !== undefined && (
        <p>
          <span className="text-muted-foreground">Answers </span>
          <a href={`#post-${answered}`} className="underline underline-offset-4">
            {describe(answered)}
          </a>
        </p>
      )}
      {replies.length > 0 && (
        <>
          <p className="text-muted-foreground">Responses and Orders</p>
          <ul className="flex flex-col gap-0.5">
            {replies.map((reply) => (
              <li key={reply}>
                <a href={`#post-${reply}`} className="underline underline-offset-4">
                  {describe(reply)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function CaseTimeline({
  data,
  caseInfo,
  details,
  claims,
  resolved,
  admin,
}: {
  data: ThreadData;
  caseInfo: CaseDescription;
  /** What the Case is and how it ended, shown first. */
  details: ReactNode;
  claims?: ReactNode;
  resolved: ResolvedCited;
  admin?: AdminControls;
}) {
  const { summaries } = describePosts(data);

  return (
    <div className="flex flex-col gap-8">
      {details}
      {claims}
      <section>
        <h2 className="mb-4 flex items-center gap-2 font-semibold">
          <ScrollText className="size-4" aria-hidden /> Docket
        </h2>
        <Timeline>
          {summaries.map(({ post, cards, isDecision, excerpt }) => {
            const filing = caseInfo.filings.get(post.postId);
            const side = filing ? sideLabel(caseInfo, filing.side) : null;
            const result = caseInfo.links.results.get(post.postId)?.result;
            const answered = caseInfo.links.answers.get(post.postId);
            const answeredFiling = answered === undefined ? undefined : caseInfo.filings.get(answered);
            return (
              <TimelineItem
                key={post.postId}
                id={`post-${post.postId}`}
                color={cards[0] ? `var(--bb-${cards[0].style}-border)` : filing?.side === "court" ? "var(--bb-verdict-border)" : "var(--muted-foreground)"}
                title={filing ? filingLabel(filing) : (cards[0]?.title ?? "Reply")}
                badge={
                  <>
                    {side && <Badge variant="outline">{side}</Badge>}
                    {result && <ResultBadge result={result} />}
                    {isDecision && <Badge>Decision</Badge>}
                    {answeredFiling && <span className="text-xs text-muted-foreground">on {filingLabel(answeredFiling)}</span>}
                  </>
                }
                meta={`${post.authorName} · ${formatDate(post.postedAt)}`}
                excerpt={excerpt}
                isOpen={isDecision}
                admin={admin?.(post.postId, true)}
              >
                <Body post={post} data={data} isAmendmentMaterial={false} />
                <p className="mt-3 flex flex-wrap gap-4 font-sans text-xs">
                  <a href={`#post-${post.postId}`} className="underline underline-offset-4">
                    Cite this filing
                  </a>
                  <NewDraftButton
                    variant="link"
                    caseThreadId={data.thread.threadId}
                    respondTo={post.postId}
                    className="h-auto p-0 text-xs font-normal text-foreground underline underline-offset-4"
                  >
                    Respond to this filing
                  </NewDraftButton>
                </p>
                <Connections postId={post.postId} data={data} caseInfo={caseInfo} resolved={resolved} />
              </TimelineItem>
            );
          })}
        </Timeline>
      </section>
    </div>
  );
}

export function CommentGroup({
  events,
  data,
  admin,
}: {
  events: { summary: { post: LoadedPost; excerpt: string } }[];
  data: ThreadData;
  admin?: AdminControls;
}) {
  const first = events[0].summary.post;
  const last = events.at(-1)!.summary.post;
  const range = first === last ? formatDate(first.postedAt) : `${formatDate(first.postedAt)} to ${formatDate(last.postedAt)}`;
  return (
    <TimelineItem
      id={`post-${first.postId}`}
      color="var(--border)"
      title={
        <span className="inline-flex items-center gap-1.5 font-normal text-muted-foreground">
          <MessagesSquare className="size-3.5" aria-hidden />
          {events.length === 1 ? "1 comment" : `${events.length} comments`}
        </span>
      }
      meta={range}
    >
      <div className="flex flex-col gap-5">
        {events.map(({ summary: { post } }) => (
          <div key={post.postId} id={post === first ? undefined : `post-${post.postId}`} className="scroll-mt-24">
            <p className="mb-2 text-xs text-muted-foreground">{post.authorName} · {formatDate(post.postedAt)}</p>
            <Body post={post} data={data} isAmendmentMaterial />
            {admin?.(post.postId)}
          </div>
        ))}
      </div>
    </TimelineItem>
  );
}

/** An amendment, with the Assent that enacted it if there was one. */
export function EventBody({
  event,
  data,
  admin,
}: {
  event: { summary: { post: LoadedPost }; assent?: { post: LoadedPost } };
  data: ThreadData;
  admin?: AdminControls;
}) {
  return (
    <>
      <Body post={event.summary.post} data={data} isAmendmentMaterial />
      {admin?.(event.summary.post.postId)}
      {event.assent && (
        <div id={`post-${event.assent.post.postId}`} className="mt-4 scroll-mt-24 border-t pt-4">
          <p className="mb-2 text-xs text-muted-foreground">
            {event.assent.post.authorName} · {formatDate(event.assent.post.postedAt)}
          </p>
          <Body post={event.assent.post} data={data} isAmendmentMaterial={false} />
        </div>
      )}
    </>
  );
}

export function AssentBadge({ assent }: { assent?: { post: LoadedPost } }) {
  if (!assent) return null;
  return (
    <Badge variant="outline" className="border-[var(--bb-sign-border)]">
      Assented {formatDate(assent.post.postedAt)}
    </Badge>
  );
}

// PROTOTYPE E: A's layout. Cases use C's timeline; legislation shows its text, then history.
import { formatDate } from "@/content/describe";
import { facts, groupEvents, legislativeEvents, outline, type ThreadData } from "./data";
import { docketNav, type NavGroup, Shell } from "./shell";
import { AssentBadge, Body, CaseTimeline, CommentGroup, EventBody, Timeline, TimelineItem } from "./timeline";

export function VariantE({ data }: { data: ThreadData }) {
  const { info } = facts(data);
  if (info.isCourt) {
    return (
      <Shell variant="E" data={data} nav={docketNav(data)}>
        <CaseTimeline data={data} />
      </Shell>
    );
  }

  const events = legislativeEvents(data);
  const [first, ...groups] = groupEvents(events);
  const enacted = first?.type === "event" ? first.event : undefined;
  const keyEvents = groups.flatMap((group) => (group.type === "event" ? [group.event] : []));
  const comments = events.filter((event) => event.kind === "comment").length;
  const history = groups;
  const nav: NavGroup[] = [
    {
      title: "Contents",
      items: outline(data.posts[0]).map((item) => ({ label: item.label, href: `#${item.anchor}`, depth: item.depth })),
    },
    {
      title: "History",
      items: keyEvents.map((event) => ({
        label: event.label,
        href: `#post-${event.summary.post.postId}`,
        detail: formatDate(event.summary.post.postedAt),
        color: event.assent ? "var(--bb-sign-border)" : event.color,
      })),
    },
  ];

  return (
    <Shell variant="E" data={data} nav={nav}>
      {enacted && (
        <section id={`post-${enacted.summary.post.postId}`} className="scroll-mt-24 font-serif text-[1.0625rem] leading-relaxed">
          <p className="mb-4 font-sans text-xs text-muted-foreground">
            Latest forum text · posted by {enacted.summary.post.authorName}, {formatDate(enacted.summary.post.postedAt)}
            {enacted.summary.post.versionCount > 1 && ` · ${enacted.summary.post.versionCount} saved versions`}
            {enacted.assent && (
              <>
                {" · "}
                <a href={`#post-${enacted.assent.post.postId}`} className="underline">
                  Assented {formatDate(enacted.assent.post.postedAt)}
                </a>
              </>
            )}
          </p>
          <Body post={enacted.summary.post} data={data} isAmendmentMaterial={data.thread.nodeId === 2003} />
          {enacted.assent && (
            <div id={`post-${enacted.assent.post.postId}`} className="mt-6 scroll-mt-24 font-sans">
              <Body post={enacted.assent.post} data={data} isAmendmentMaterial={false} />
            </div>
          )}
        </section>
      )}

      {history.length > 0 && (
        <section className="mt-12 border-t pt-8">
          <h2 className="mb-1 text-lg font-semibold">History</h2>
          <p className="mb-5 text-sm text-muted-foreground">
            {keyEvents.length} key events and {comments} comments. Amendments are suggested from their formatting, and are
            not merged into the text above.
          </p>
          <Timeline>
            {groups.map((group) =>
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
    </Shell>
  );
}

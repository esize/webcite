// PROTOTYPE F: A's layout. Everything is on the timeline, with the enacted text first.
import { BookText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/content/describe";
import { facts, groupEvents, legislativeEvents, outline, type ThreadData } from "./data";
import { docketNav, type NavGroup, Shell } from "./shell";
import { AssentBadge, Body, CaseTimeline, CommentGroup, EventBody, Timeline, TimelineItem } from "./timeline";

const LEGEND = [
  ["Enacted text", "var(--primary)"],
  ["Likely amendment", "var(--bb-approve-border)"],
  ["Presidential Assent", "var(--bb-sign-border)"],
  ["Veto", "var(--bb-veto-border)"],
  ["Comments", "var(--border)"],
] as const;

export function VariantF({ data }: { data: ThreadData }) {
  const { info } = facts(data);
  if (info.isCourt) {
    return (
      <Shell variant="F" data={data} nav={docketNav(data)}>
        <CaseTimeline data={data} />
      </Shell>
    );
  }

  const events = legislativeEvents(data);
  const groups = groupEvents(events);
  const nav: NavGroup[] = [
    {
      title: "Contents",
      items: outline(data.posts[0]).map((item) => ({ label: item.label, href: `#${item.anchor}`, depth: item.depth })),
    },
    {
      title: "Timeline",
      items: groups.map((group) =>
        group.type === "comments"
          ? {
              label: `${group.events.length} comment${group.events.length === 1 ? "" : "s"}`,
              href: `#post-${group.events[0].summary.post.postId}`,
              color: "var(--border)",
            }
          : {
              label: group.event.label,
              href: `#post-${group.event.summary.post.postId}`,
              detail: formatDate(group.event.summary.post.postedAt),
              color: group.event.assent ? "var(--bb-sign-border)" : group.event.color,
              isStrong: group.event.kind === "enacted",
            },
      ),
    },
  ];

  return (
    <Shell variant="F" data={data} nav={nav}>
      <div className="mb-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {LEGEND.map(([label, color]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full ring-1 ring-border" style={{ background: color }} aria-hidden />
            {label}
          </span>
        ))}
      </div>
      <Timeline>
        {groups.map((group) =>
          group.type === "comments" ? (
            <CommentGroup key={group.events[0].summary.post.postId} events={group.events} data={data} />
          ) : (
            <TimelineItem
              key={group.event.summary.post.postId}
              id={`post-${group.event.summary.post.postId}`}
              color={group.event.color}
              title={
                group.event.kind === "enacted" ? (
                  <span className="inline-flex items-center gap-1.5"><BookText className="size-4" aria-hidden />Enacted text</span>
                ) : (
                  group.event.label
                )
              }
              badge={
                <>
                  <AssentBadge assent={group.event.assent} />
                  {group.event.summary.post.versionCount > 1 && (
                    <Badge variant="outline">{group.event.summary.post.versionCount} versions</Badge>
                  )}
                </>
              }
              meta={`${group.event.summary.post.authorName} · ${formatDate(group.event.summary.post.postedAt)}`}
              excerpt={group.event.summary.excerpt}
              isOpen={group.event.kind === "enacted"}
            >
              {group.event.kind === "enacted" ? (
                <>
                  <div className="font-serif text-[1.0625rem] leading-relaxed">
                    <Body post={group.event.summary.post} data={data} isAmendmentMaterial={data.thread.nodeId === 2003} />
                  </div>
                  {group.event.assent && (
                    <div id={`post-${group.event.assent.post.postId}`} className="mt-4 scroll-mt-24 border-t pt-4">
                      <Body post={group.event.assent.post} data={data} isAmendmentMaterial={false} />
                    </div>
                  )}
                </>
              ) : (
                <EventBody event={group.event} data={data} />
              )}
            </TimelineItem>
          ),
        )}
      </Timeline>
    </Shell>
  );
}

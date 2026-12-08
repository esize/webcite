import { ChevronDown, ExternalLink, FilePen, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NewDraftButton } from "@/components/new-draft-menu";
import type { ReactNode } from "react";
import { getViewer } from "@/auth/access";
import { getDb } from "@/db/client";
import { isBookmarked } from "@/reader/store";
import { describeThread, formatDate, formatTime, threadUrl } from "@/content/describe";
import type { ThreadData } from "@/content/history";
import { BookmarkButton } from "./bookmark-button";
import type { CitationTarget } from "@/content/citations";
import { CitationTool, type PassageMap } from "./citation-tool";
import { otherShortTitles } from "@/content/short-titles";
import { DocumentHeading } from "./heading";
import { Panel } from "./panel";

export type NavGroup = {
  title: string;
  items: { label: string; href: string; detail?: string; color?: string; depth?: number; isStrong?: boolean }[];
};

function NavLinks({ groups }: { groups: NavGroup[] }) {
  return groups.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            <p className="mb-1 px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{group.title}</p>
            {group.items.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="flex items-baseline gap-2 rounded px-2 py-1 hover:bg-muted"
                style={{ paddingLeft: `${0.5 + (item.depth ?? 0) * 0.75}rem` }}
              >
                {item.color && (
                  <span className="size-2 shrink-0 self-center rounded-full" style={{ background: item.color }} aria-hidden />
                )}
                <span className={item.isStrong ? "truncate font-semibold" : "truncate"}>{item.label}</span>
                {item.detail && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{item.detail}</span>}
              </a>
            ))}
          </div>
  ));
}

function ContentsNav({ groups }: { groups: NavGroup[] }) {
  if (groups.length === 0) return <div className="hidden lg:block" />;
  return (
    <>
      <nav aria-label="Contents" className="hidden lg:block">
        <div className="sticky top-(--sticky-top) flex max-h-[calc(100svh_-_var(--sticky-top)_-_1rem)] flex-col gap-5 overflow-y-auto text-sm">
          <NavLinks groups={groups} />
        </div>
      </nav>
      {/* On small screens the contents become a menu above the document. */}
      <Collapsible render={<Card className="group gap-3 lg:hidden" />}>
        <CardHeader>
          <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Contents
            <ChevronDown className="size-4 transition-transform group-data-open:rotate-180" aria-hidden />
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent render={<nav aria-label="Contents" />} className="flex max-h-[60svh] flex-col gap-4 overflow-y-auto px-(--card-spacing)">
          <NavLinks groups={groups} />
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}

async function BookmarkSlot({ threadId }: { threadId: number }) {
  const viewer = await getViewer();
  if (viewer.status !== "reader") return null;
  return <BookmarkButton threadId={threadId} initial={await isBookmarked(getDb(), viewer.userId, threadId)} />;
}

/** A document page: contents on the left, the document, then citation tools. */
export function DocumentLayout({
  data,
  nav,
  citation,
  passages,
  citationWarning,
  status,
  adminBar,
  heading,
  sidebar,
  children,
}: {
  data: ThreadData;
  nav: NavGroup[];
  /** The whole document, as cited by its title. */
  citation: CitationTarget;
  passages: PassageMap;
  citationWarning?: string;
  /** The status an admin set, shown instead of the forum's. */
  status?: string;
  /** Admin tools, above the document. */
  adminBar?: ReactNode;
  /** Replaces the heading, so an admin can edit it in place. */
  heading?: ReactNode;
  /** Extra side panel content, such as Cited by. */
  sidebar?: ReactNode;
  children: ReactNode;
}) {
  const { thread, posts } = data;
  const info = describeThread(thread);

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[230px_minmax(0,1fr)_280px]">
      <ContentsNav groups={nav} />

      <Card render={<article />} className="block min-w-0 overflow-visible px-5 py-6 text-base sm:px-10 sm:py-8">
        {adminBar}
        {heading ?? (
          <DocumentHeading
            kicker={info.court ?? info.kindLabel}
            status={status || thread.prefix}
            title={thread.title}
            alsoCitedAs={otherShortTitles(thread.shortTitles.current, thread.title)}
          />
        )}
        <p className="mt-3 text-sm text-muted-foreground">
          Posted {formatDate(thread.postedAt)} · {posts.length} posts · checked against the forum{" "}
          {formatTime(thread.checkedAt)}
        </p>
        {info.notices.map((notice) => (
          <Alert key={notice.title} role="note" className="mt-4">
            <Info />
            <AlertTitle>{notice.title}</AlertTitle>
            <AlertDescription>{notice.body}</AlertDescription>
          </Alert>
        ))}
        <div className="mt-8">{children}</div>
      </Card>

      <aside className="min-w-0">
        {/* On wide screens the side panel scrolls on its own, beside the document. Its cards keep their full height instead of shrinking to fit. */}
        <div className="flex flex-col gap-4 *:shrink-0 lg:sticky lg:top-(--sticky-top) lg:-mx-1 lg:max-h-[calc(100svh_-_var(--sticky-top)_-_1rem)] lg:overflow-y-auto lg:overscroll-contain lg:px-1 lg:pb-4">
          <CitationTool
            threadId={thread.threadId}
            title={thread.title}
            isCourt={info.isCourt}
            document={citation}
            shortTitles={otherShortTitles(thread.shortTitles.current, thread.title)}
            passages={passages}
            postNumbers={Object.fromEntries(posts.map((post) => [post.postId, post.position + 1]))}
            hrefBase={`/threads/${thread.threadId}`}
            warning={citationWarning}
          />
          <Panel id="this-document" title="This document" contentClassName="flex flex-col gap-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              nativeButton={false}
              render={<a href={threadUrl(thread.threadId)} target="_blank" rel="noopener noreferrer" />}
            >
              <ExternalLink data-icon="inline-start" />
              View on the forum
            </Button>
            <BookmarkSlot threadId={thread.threadId} />
            {info.isCourt && (
              <NewDraftButton variant="outline" size="sm" className="w-full" caseThreadId={thread.threadId}>
                <FilePen data-icon="inline-start" />
                Draft a filing
              </NewDraftButton>
            )}
          </Panel>
          {sidebar}
        </div>
      </aside>
    </div>
  );
}

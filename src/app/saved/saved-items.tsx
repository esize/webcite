"use client";

import { Bookmark, BookmarkPlus, Copy, type LucideIcon, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/content/describe";
import { recordCitationCopy, type Removed, removeSaved, restoreSaved, setNote } from "@/reader/actions";
import type { SavedBookmark, SavedCitationItem } from "@/reader/store";

const UNDO_MS = 6_000;

function Note({ value, onSave, label }: { value: string; onSave: (note: string) => void; label: string }) {
  return (
    <Textarea
      aria-label={label}
      defaultValue={value}
      placeholder="Add a note"
      maxLength={5_000}
      rows={2}
      onBlur={(event) => event.target.value !== value && onSave(event.target.value)}
      className="min-h-0"
    />
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Citation copied");
    void recordCitationCopy("bbcode").catch(() => undefined);
  } catch {
    toast.error("Couldn't copy. Select the citation and copy it instead.");
  }
}

/** Where a removed item was: "Removed", with Undo for a few seconds. */
function RemovedRow({ title, onUndo }: { title: string; onUndo: (() => void) | null }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
      <span className="min-w-0 flex-1 truncate">Removed &ldquo;{title}&rdquo;</span>
      <Button size="sm" variant="outline" disabled={!onUndo} onClick={onUndo ?? undefined}>
        Undo
      </Button>
    </div>
  );
}

function Section({
  id,
  title,
  count,
  empty,
  children,
}: {
  id: string;
  title: string;
  count: number;
  empty: { icon: LucideIcon; title: string; description: string } | null;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title} ({count})
      </h2>
      {empty && (
        <Empty className="border border-dashed p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <empty.icon />
            </EmptyMedia>
            <EmptyTitle>{empty.title}</EmptyTitle>
            <EmptyDescription>{empty.description}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {children}
    </section>
  );
}

type Gone = { removed: Removed | null; canUndo: boolean };

export function SavedItems({ bookmarks, citations }: { bookmarks: SavedBookmark[]; citations: SavedCitationItem[] }) {
  // Removed items, by key, while their Undo is offered.
  const [gone, setGone] = useState<Record<string, Gone>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const forget = (key: string) =>
    setGone((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });

  const remove = async (key: string, kind: "bookmark" | "citation", id: number) => {
    setGone((current) => ({ ...current, [key]: { removed: null, canUndo: true } }));
    const removed = await removeSaved(kind, id).catch(() => null);
    if (!removed) {
      forget(key);
      toast.error("Couldn't remove it. Try again.");
      return;
    }
    setGone((current) => ({ ...current, [key]: { removed, canUndo: true } }));
    timers.current.set(
      key,
      setTimeout(() => setGone((current) => (current[key] ? { ...current, [key]: { ...current[key], canUndo: false } } : current)), UNDO_MS),
    );
  };

  const undo = async (key: string, removed: Removed) => {
    clearTimeout(timers.current.get(key));
    try {
      await restoreSaved(removed);
      forget(key);
    } catch {
      toast.error("Couldn't put it back.");
    }
  };

  const slot = (key: string, title: string, row: ReactNode) => {
    const item = gone[key];
    if (!item) return row;
    if (!item.canUndo) return null;
    const { removed } = item;
    return <RemovedRow key={key} title={title} onUndo={removed ? () => void undo(key, removed) : null} />;
  };

  const shownCitations = citations.filter((item) => !gone[`c${item.id}`]);
  const shownBookmarks = bookmarks.filter((item) => !gone[`b${item.threadId}`]);
  const isEmpty = (keys: string[]) => keys.every((key) => gone[key] && !gone[key].canUndo);

  return (
    <div className="flex flex-col gap-8">
      <Section
        id="citations"
        title="Saved citations"
        count={shownCitations.length}
        empty={
          isEmpty(citations.map((item) => `c${item.id}`))
            ? { icon: BookmarkPlus, title: "No saved citations", description: "Use “Save citation” on any document to keep a citation here." }
            : null
        }
      >
        {citations.map((item) =>
          slot(
            `c${item.id}`,
            item.title,
            <Card key={item.id} render={<article />} className="gap-2 px-4 text-base">
              <div className="flex flex-wrap items-baseline gap-2">
                <Link href={item.href} className="font-medium underline-offset-4 hover:underline">
                  {item.title}
                </Link>
                <span className="text-xs text-muted-foreground">Saved {formatDate(item.savedAt)}</span>
              </div>
              <pre className="rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{item.citation.plain}</pre>
              <Note label={`Note for ${item.title}`} value={item.note} onSave={(note) => setNote("citation", item.id, note)} />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => copy(item.citation.bbcode)}>
                  <Copy data-icon="inline-start" />
                  Copy BBCode
                </Button>
                <Button size="sm" variant="ghost" onClick={() => remove(`c${item.id}`, "citation", item.id)}>
                  <X data-icon="inline-start" />
                  Remove
                </Button>
              </div>
            </Card>,
          ),
        )}
      </Section>

      <Section
        id="bookmarks"
        title="Bookmarks"
        count={shownBookmarks.length}
        empty={
          isEmpty(bookmarks.map((item) => `b${item.threadId}`))
            ? { icon: Bookmark, title: "No bookmarks", description: "Bookmark a document to find its latest forum text here." }
            : null
        }
      >
        {bookmarks.map((item) =>
          slot(
            `b${item.threadId}`,
            item.title,
            <Card key={item.threadId} render={<article />} className="gap-2 px-4 text-base">
              <div className="flex flex-wrap items-baseline gap-2">
                <Link href={`/threads/${item.threadId}`} className="font-medium underline-offset-4 hover:underline">
                  {item.title}
                </Link>
                <span className="text-xs text-muted-foreground">Saved {formatDate(item.savedAt)}</span>
              </div>
              <Note
                label={`Note for ${item.title}`}
                value={item.note}
                onSave={(note) => setNote("bookmark", item.threadId, note)}
              />
              <div>
                <Button size="sm" variant="ghost" onClick={() => remove(`b${item.threadId}`, "bookmark", item.threadId)}>
                  <X data-icon="inline-start" />
                  Remove
                </Button>
              </div>
            </Card>,
          ),
        )}
      </Section>
    </div>
  );
}

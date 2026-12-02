"use client";

import { Check, Copy, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/content/describe";
import { removeSaved, setNote } from "@/reader/actions";
import type { SavedBookmark, SavedCitationItem } from "@/reader/store";

function Note({ value, onSave, label }: { value: string; onSave: (note: string) => void; label: string }) {
  return (
    <textarea
      aria-label={label}
      defaultValue={value}
      placeholder="Add a note"
      maxLength={5_000}
      rows={2}
      onBlur={(event) => event.target.value !== value && onSave(event.target.value)}
      className="w-full rounded-md border bg-transparent px-2 py-1 text-sm"
    />
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
      {copied ? "Copied" : "Copy BBCode"}
    </Button>
  );
}

export function SavedItems({ bookmarks, citations }: { bookmarks: SavedBookmark[]; citations: SavedCitationItem[] }) {
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="citations" className="flex flex-col gap-3">
        <h2 id="citations" className="text-lg font-semibold">
          Saved citations ({citations.length})
        </h2>
        {citations.length === 0 && (
          <p className="text-sm text-muted-foreground">Use &ldquo;Save citation&rdquo; on any document to keep a citation here.</p>
        )}
        {citations.map((item) => (
          <article key={item.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <Link href={item.href} className="font-medium underline-offset-4 hover:underline">
                {item.title}
              </Link>
              <span className="text-xs text-muted-foreground">Saved {formatDate(item.savedAt)}</span>
            </div>
            <pre className="rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{item.citation.plain}</pre>
            <Note label={`Note for ${item.title}`} value={item.note} onSave={(note) => setNote("citation", item.id, note)} />
            <div className="flex gap-2">
              <CopyButton text={item.citation.bbcode} />
              <Button size="sm" variant="ghost" onClick={() => removeSaved("citation", item.id)}>
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </div>
          </article>
        ))}
      </section>

      <section aria-labelledby="bookmarks" className="flex flex-col gap-3">
        <h2 id="bookmarks" className="text-lg font-semibold">
          Bookmarks ({bookmarks.length})
        </h2>
        {bookmarks.length === 0 && (
          <p className="text-sm text-muted-foreground">Bookmark a document to find its latest forum text here.</p>
        )}
        {bookmarks.map((item) => (
          <article key={item.threadId} className="flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-sm">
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
              <Button size="sm" variant="ghost" onClick={() => removeSaved("bookmark", item.threadId)}>
                <Trash2 data-icon="inline-start" />
                Remove
              </Button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

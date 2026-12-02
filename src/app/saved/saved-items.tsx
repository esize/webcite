"use client";

import { Check, Copy, Download, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/content/describe";
import { savedActions, useSaved } from "@/lib/saved";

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

export function SavedItems() {
  const saved = useSaved();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportFile = () => {
    const blob = new Blob([savedActions.exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `webcite-saved-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    const result = savedActions.importData(await file.text());
    setMessage("error" in result ? result.error : `Added ${result.added} items.`);
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={exportFile}>
          <Download data-icon="inline-start" />
          Export
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          <Upload data-icon="inline-start" />
          Import
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
            event.target.value = "";
          }}
        />
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
      </div>

      <section aria-labelledby="citations" className="flex flex-col gap-3">
        <h2 id="citations" className="text-lg font-semibold">
          Saved citations ({saved.citations.length})
        </h2>
        {saved.citations.length === 0 && (
          <p className="text-sm text-muted-foreground">Use &ldquo;Save citation&rdquo; on any document to keep a citation here.</p>
        )}
        {saved.citations.map((item) => (
          <article key={item.id} className="flex flex-col gap-2 rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <Link href={item.href} className="font-medium underline-offset-4 hover:underline">
                {item.title}
              </Link>
              <span className="text-xs text-muted-foreground">Saved {formatDate(new Date(item.savedAt))}</span>
            </div>
            <pre className="rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{item.citation.plain}</pre>
            <Note
              label={`Note for ${item.title}`}
              value={item.note}
              onSave={(note) => savedActions.setNote("citations", item.id, note)}
            />
            <div className="flex gap-2">
              <CopyButton text={item.citation.bbcode} />
              <Button size="sm" variant="ghost" onClick={() => savedActions.remove("citations", item.id)}>
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </div>
          </article>
        ))}
      </section>

      <section aria-labelledby="bookmarks" className="flex flex-col gap-3">
        <h2 id="bookmarks" className="text-lg font-semibold">
          Bookmarks ({saved.bookmarks.length})
        </h2>
        {saved.bookmarks.length === 0 && (
          <p className="text-sm text-muted-foreground">Bookmark a document to find its latest forum text here.</p>
        )}
        {saved.bookmarks.map((item) => (
          <article key={item.threadId} className="flex flex-col gap-2 rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <Link href={`/threads/${item.threadId}`} className="font-medium underline-offset-4 hover:underline">
                {item.title}
              </Link>
              <span className="text-xs text-muted-foreground">Saved {formatDate(new Date(item.savedAt))}</span>
            </div>
            <Note
              label={`Note for ${item.title}`}
              value={item.note}
              onSave={(note) => savedActions.setNote("bookmarks", item.threadId, note)}
            />
            <div>
              <Button size="sm" variant="ghost" onClick={() => savedActions.remove("bookmarks", item.threadId)}>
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

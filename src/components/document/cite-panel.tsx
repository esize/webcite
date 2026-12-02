"use client";

import { BookmarkPlus, Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type CitationFormat = "bbcode" | "plain" | "markdown";
export type CitationSet = Record<CitationFormat, string> & { warning?: string };

const LABELS: Record<CitationFormat, string> = { bbcode: "BBCode", plain: "Text", markdown: "Markdown" };

export function CitePanel({
  citations,
  title = "Cite this document",
  hint,
  onSave,
}: {
  citations: CitationSet;
  title?: string;
  hint?: string;
  onSave?: () => Promise<boolean>;
}) {
  const [format, setFormat] = useState<CitationFormat>("bbcode");
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState<"saved" | "failed" | null>(null);

  const save = async () => {
    const ok = await onSave?.().catch(() => false);
    setSaved(ok ? "saved" : "failed");
    setTimeout(() => setSaved(null), 1500);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(citations[format]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <Tabs value={format} onValueChange={(value) => setFormat(value as CitationFormat)} className="mt-3">
        <TabsList>
          {(Object.keys(LABELS) as CitationFormat[]).map((key) => (
            <TabsTrigger key={key} value={key}>
              {LABELS[key]}
            </TabsTrigger>
          ))}
        </TabsList>
        {(Object.keys(LABELS) as CitationFormat[]).map((key) => (
          <TabsContent key={key} value={key}>
            {/* Long forum addresses have no spaces, so they must wrap anywhere. */}
            <pre className="mt-2 max-w-full rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">
              {citations[key]}
            </pre>
          </TabsContent>
        ))}
      </Tabs>
      {citations.warning && (
        <p role="note" className="mt-2 rounded-md bg-muted px-2 py-1.5 text-xs">
          {citations.warning}
        </p>
      )}
      <Button className="mt-3 w-full" size="sm" onClick={copy}>
        {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
        {copied ? "Copied" : "Copy citation"}
      </Button>
      {onSave && (
        <Button className="mt-2 w-full" size="sm" variant="outline" onClick={save}>
          {saved === "saved" ? <Check data-icon="inline-start" /> : <BookmarkPlus data-icon="inline-start" />}
          {saved === "saved" ? "Saved" : saved === "failed" ? "Couldn't save" : "Save citation"}
        </Button>
      )}
    </div>
  );
}

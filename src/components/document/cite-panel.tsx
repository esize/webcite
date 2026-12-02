"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type CitationFormat = "bbcode" | "plain" | "markdown";
export type CitationSet = Record<CitationFormat, string> & { warning?: string };

const LABELS: Record<CitationFormat, string> = { bbcode: "BBCode", plain: "Text", markdown: "Markdown" };

export function CitePanel({ citations, title = "Cite this document" }: { citations: CitationSet; title?: string }) {
  const [format, setFormat] = useState<CitationFormat>("bbcode");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(citations[format]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-w-0 rounded-xl border bg-background p-4 shadow-sm">
      <h2 className="text-sm font-semibold">{title}</h2>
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
      {citations.warning && <p className="mt-2 text-xs text-muted-foreground">{citations.warning}</p>}
      <Button className="mt-3 w-full" size="sm" onClick={copy}>
        {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
        {copied ? "Copied" : "Copy citation"}
      </Button>
    </div>
  );
}

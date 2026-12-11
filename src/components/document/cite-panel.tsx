"use client";

import { BookmarkPlus, Copy, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { recordCitationCopy } from "@/reader/actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Panel } from "./panel";

export type CitationFormat = "bbcode" | "plain" | "markdown";
export type CitationSet = Record<CitationFormat, string> & { warning?: string };

const LABELS: Record<CitationFormat, string> = { bbcode: "BBCode", plain: "Text", markdown: "Markdown" };

export function CitePanel({
  citations,
  title = "Cite this document",
  hint,
  citeAs,
  onSave,
}: {
  citations: CitationSet;
  title?: string;
  hint?: string;
  /** A choice of names to cite the document by. */
  citeAs?: ReactNode;
  onSave?: () => Promise<boolean>;
}) {
  const [format, setFormat] = useState<CitationFormat>("bbcode");
  const router = useRouter();

  const save = async () => {
    const ok = await onSave?.().catch(() => false);
    if (ok) toast.success("Citation saved", { action: { label: "View saved", onClick: () => router.push("/saved") } });
    else toast.error("Couldn't save the citation. Try again.");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(citations[format]);
      toast.success("Citation copied");
      void recordCitationCopy(format).catch(() => undefined);
    } catch {
      toast.error("Couldn't copy. Select the citation and copy it instead.");
    }
  };

  return (
    <Panel title={title}>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {citeAs}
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
        <Alert role="note" className="mt-2">
          <TriangleAlert />
          <AlertDescription className="text-xs">{citations.warning}</AlertDescription>
        </Alert>
      )}
      <Button className="mt-3 w-full" size="sm" onClick={copy}>
        <Copy data-icon="inline-start" />
        Copy citation
      </Button>
      {onSave && (
        <Button className="mt-2 w-full" size="sm" variant="outline" onClick={save}>
          <BookmarkPlus data-icon="inline-start" />
          Save citation
        </Button>
      )}
    </Panel>
  );
}

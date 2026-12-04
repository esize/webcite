"use client";

import type { JSONContent } from "@tiptap/core";
import { CircleAlert, Check, Copy } from "lucide-react";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DocumentEditor } from "@/components/drafting/document-editor";
import { BackLink } from "@/components/page";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { checkCitations, saveDraft } from "@/drafting/actions";
import { DraftMenu } from "../draft-actions";
import { ShareDraft } from "./share-draft";
import { toBbCode } from "@/drafting/bbcode";
import { type DraftProblems, draftProblems, linkedUrls, type RepealedCitation } from "@/drafting/checks";

const SAVE_DELAY_MS = 1_000;

type SaveState = "saved" | "unsaved" | "saving" | "conflict" | "error";

const SAVE_LABELS: Record<SaveState, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  conflict: "Not saved",
  error: "Couldn't save",
};

function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const isProblem = state === "error" || state === "conflict";
  return (
    <div className="ml-auto flex items-center gap-2">
      <p role="status" className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", isProblem && "text-destructive")}>
        {state === "saving" && <Spinner role="presentation" aria-hidden />}
        {state === "saved" && <Check className="size-4" aria-hidden />}
        {isProblem && <CircleAlert className="size-4" aria-hidden />}
        {SAVE_LABELS[state]}
      </p>
      {state === "error" && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

function dataUrl(imageId: number): Promise<string> {
  return fetch(`/drafts/images/${imageId}`)
    .then((response) => {
      if (!response.ok) throw new Error("Image missing");
      return response.blob();
    })
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        }),
    );
}

// Private-use characters mark where each image goes, since BBCode text can't contain them.
const IMAGE_MARK = /\uE000(\d+)\uE001/g;

/**
 * The BBCode as rich text with each exhibit's image inside it, so pasting
 * into the forum's editor uploads the images as attachments.
 */
async function richCopy(content: JSONContent): Promise<Blob> {
  const marked = toBbCode(content, new Date(), (imageId) => `\uE000${imageId}\uE001`);
  const ids = [...new Set([...marked.matchAll(IMAGE_MARK)].map((match) => Number(match[1])))];
  const urls = new Map(await Promise.all(ids.map(async (id) => [id, await dataUrl(id)] as const)));
  const html = marked
    .split("\n")
    .map((line) => escapeHtml(line).replace(IMAGE_MARK, (_match, id: string) => `<img src="${urls.get(Number(id))}">`))
    .join("<br>");
  return new Blob([`<div>${html}</div>`], { type: "text/html" });
}

const hasImages = (node: JSONContent): boolean =>
  (node.type === "draftImage" && typeof node.attrs?.imageId === "number") || (node.content ?? []).some(hasImages);

async function copyDraft(content: JSONContent) {
  const plain = toBbCode(content);
  if (!hasImages(content)) {
    await navigator.clipboard.writeText(plain);
    return;
  }
  // Promised blobs keep Safari's permission from the click while the images load.
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": new Blob([plain], { type: "text/plain" }),
      "text/html": richCopy(content),
    }),
  ]);
}

function ProblemList({ problems }: { problems: DraftProblems }) {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-left text-sm">
      {problems.emptyFields.length > 0 && (
        <li>
          {problems.emptyFields.length === 1 ? "A field is" : `${problems.emptyFields.length} fields are`} still empty, and will be
          copied as their labels: {problems.emptyFields.map((label) => `"${label}"`).join(", ")}.
        </li>
      )}
      {problems.repealed.map((item) => (
        <li key={item.url}>
          It cites <strong>{item.title}</strong>, which is {item.status.toLowerCase()}.
        </li>
      ))}
    </ul>
  );
}

function CopyBbCode({ content, repealed }: { content: JSONContent; repealed: RepealedCitation[] }) {
  const [problems, setProblems] = useState<DraftProblems | null>(null);
  const copy = async () => {
    setProblems(null);
    try {
      await copyDraft(content);
      toast.success("BBCode copied. Paste it into a new forum post.");
    } catch {
      toast.error("Couldn't copy. Open the BBCode tab and copy the text from there.");
    }
  };
  return (
    <>
    <AlertDialog open={problems !== null} onOpenChange={(open) => !open && setProblems(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Check this draft before filing</AlertDialogTitle>
          <AlertDialogDescription render={<div />}>{problems && <ProblemList problems={problems} />}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <AlertDialogAction onClick={copy}>Copy anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Button
      size="sm"
      onClick={() => {
        const found = draftProblems(content, repealed);
        if (found.emptyFields.length > 0 || found.repealed.length > 0) {
          setProblems(found);
          return;
        }
        void copy();
      }}
    >
      <Copy data-icon="inline-start" />
      Copy BBCode
    </Button>
    </>
  );
}

export function DraftEditor({
  draftId,
  initialTitle,
  initialContent,
  initialRevision,
  kind,
  filedExhibits,
  initialRepealed,
  filerName,
  isFiled,
  shareToken,
}: {
  draftId: number;
  shareToken: string | null;
  kind: string | null;
  filedExhibits: Record<string, number>;
  initialRepealed: RepealedCitation[];
  filerName: string;
  isFiled: boolean;
  initialTitle: string;
  initialContent: JSONContent;
  initialRevision: number;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const revision = useRef(initialRevision);
  const latest = useRef({ title: initialTitle, content: initialContent });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasConflict = useRef(false);
  const [repealed, setRepealed] = useState(initialRepealed);
  const checkedUrls = useRef(linkedUrls(initialContent).join("\n"));
  const checkTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Checks the Draft's citations again when its links change. */
  const recheckCitations = (next: JSONContent) => {
    const urls = linkedUrls(next);
    const key = urls.join("\n");
    if (key === checkedUrls.current) return;
    checkedUrls.current = key;
    clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => {
      void checkCitations(urls).then((found) => {
        if (checkedUrls.current === key) setRepealed(found);
      });
    }, SAVE_DELAY_MS);
  };

  const save = async () => {
    setSaveState("saving");
    try {
      const { title: nextTitle, content: nextContent } = latest.current;
      const result = await saveDraft(draftId, revision.current, nextTitle, JSON.stringify(nextContent));
      if (result.status === "saved") {
        revision.current = result.revision;
        setSaveState("saved");
        return;
      }
      // Saving again after a conflict would overwrite the other tab's work.
      hasConflict.current = result.status === "conflict";
      setSaveState(hasConflict.current ? "conflict" : "error");
    } catch {
      setSaveState("error");
    }
  };

  const change = (next: Partial<typeof latest.current>) => {
    latest.current = { ...latest.current, ...next };
    if (next.title !== undefined) setTitle(next.title);
    if (next.content !== undefined) {
      setContent(next.content);
      recheckCitations(next.content);
    }
    if (hasConflict.current) return;
    setSaveState("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  };

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(checkTimer.current);
    },
    [],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saveState === "unsaved" || saveState === "saving") event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <BackLink href="/drafts">Drafts</BackLink>
        <SaveStatus state={saveState} onRetry={() => void save()} />
        <ShareDraft draftId={draftId} initialToken={shareToken} />
        <CopyBbCode content={content} repealed={repealed} />
        <DraftMenu draftId={draftId} title={title} isFiled={isFiled} />
      </div>

      {saveState === "conflict" && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>This draft changed in another tab</AlertTitle>
          <AlertDescription>Reload to see the latest version. Changes made here since then won&apos;t be saved.</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              Reload
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Input
        aria-label="Title"
        value={title}
        maxLength={200}
        onChange={(event) => change({ title: event.target.value })}
        className="h-auto border-none px-0 font-serif text-2xl font-semibold shadow-none focus-visible:ring-0 md:text-3xl"
      />

      <DocumentEditor
        initialContent={initialContent}
        content={content}
        onChange={(next) => change({ content: next })}
        mode="draft"
        kind={kind}
        draftId={draftId}
        filedExhibits={filedExhibits}
        filerName={filerName}
      />
    </div>
  );
}

"use client";

import type { JSONContent } from "@tiptap/core";
import { CircleAlert, Check, Copy } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type * as Y from "yjs";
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
import { checkCitations } from "@/drafting/actions";
import type { PresenceUser } from "@/drafting/presence";
import type { DraftRole } from "@/drafting/store";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { formatTime } from "@/content/describe";
import { TITLE_FIELD, TITLE_MAX, withDocAttrs } from "@/drafting/ydoc";
import { DraftMenu } from "../draft-actions";
import { Presence } from "./presence";
import { ShareDraft } from "./share-draft";
import { type SyncState, useDraftDoc } from "./use-draft-doc";
import { toBbCode } from "@/drafting/bbcode";
import { type DraftProblems, draftProblems, linkedUrls, type RepealedCitation } from "@/drafting/checks";

const CHECK_DELAY_MS = 1_000;

const SYNC_LABELS: Record<SyncState, string> = {
  connecting: "Connecting…",
  saved: "Saved",
  saving: "Saving…",
  offline: "Reconnecting…",
  denied: "Can't open",
};

function SaveStatus({ state }: { state: SyncState }) {
  const isProblem = state === "offline" || state === "denied";
  return (
    <p role="status" className={cn("ml-auto flex items-center gap-1.5 text-sm text-muted-foreground", isProblem && "text-destructive")}>
      {(state === "saving" || state === "connecting") && <Spinner role="presentation" aria-hidden />}
      {state === "saved" && <Check className="size-4" aria-hidden />}
      {isProblem && <CircleAlert className="size-4" aria-hidden />}
      {SYNC_LABELS[state]}
    </p>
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

type DraftDetails = {
  draftId: number;
  role: DraftRole;
  owner: { id: string; name: string };
  /** The Reader with the Draft open, as their cursor shows to other editors. */
  self: PresenceUser;
  /** When the Draft is deleted because its owner lost access to WebCite. */
  deletedOn: Date | null;
  shareToken: string | null;
  editToken: string | null;
  kind: string | null;
  filedExhibits: Record<string, number>;
  initialRepealed: RepealedCitation[];
  filerName: string;
  isFiled: boolean;
  initialTitle: string;
  initialContent: JSONContent;
};

/** A Draft's title, kept in its shared document so every editor sees changes as they're typed. */
function useSharedTitle(doc: Y.Doc) {
  const text = doc.getText(TITLE_FIELD);
  const [title, setTitle] = useState(() => text.toString());
  useEffect(() => {
    const update = () => setTitle(text.toString());
    text.observe(update);
    return () => text.unobserve(update);
  }, [text]);
  const change = (next: string) =>
    doc.transact(() => {
      text.delete(0, text.length);
      text.insert(0, next.slice(0, TITLE_MAX));
    });
  return [title, change] as const;
}

type Loaded = { doc: Y.Doc; provider: HocuspocusProvider; state: SyncState; details: DraftDetails };

function SharedDraft({ doc, provider, state, details }: Loaded) {
  const { draftId, initialContent, initialRepealed } = details;
  const [title, setTitle] = useSharedTitle(doc);
  const [content, setContent] = useState(initialContent);
  const [repealed, setRepealed] = useState(initialRepealed);
  const checkedUrls = useRef(linkedUrls(initialContent).join("\n"));
  const checkTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(checkTimer.current), []);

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
    }, CHECK_DELAY_MS);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <BackLink href="/drafts">Drafts</BackLink>
        {details.role === "editor" && <p className="text-sm text-muted-foreground">{details.owner.name}&apos;s draft</p>}
        <SaveStatus state={state} />
        <Presence provider={provider} selfId={details.self.id} />
        {details.role === "owner" && <ShareDraft draftId={draftId} shareToken={details.shareToken} editToken={details.editToken} />}
        <CopyBbCode content={content} repealed={repealed} />
        <DraftMenu draftId={draftId} title={title} isFiled={details.isFiled} role={details.role} />
      </div>

      {details.deletedOn && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>This draft will be deleted on {formatTime(details.deletedOn)}</AlertTitle>
          <AlertDescription>
            {details.owner.name} no longer has access to WebCite, so their drafts will be deleted. Duplicate it from the More menu
            to keep your own copy.
          </AlertDescription>
        </Alert>
      )}

      {state === "offline" && (
        <Alert>
          <CircleAlert />
          <AlertTitle>Can&apos;t reach WebCite</AlertTitle>
          <AlertDescription>Keep this page open. Changes made here are sent as soon as the connection comes back.</AlertDescription>
        </Alert>
      )}

      <Input
        aria-label="Title"
        value={title}
        maxLength={TITLE_MAX}
        onChange={(event) => setTitle(event.target.value)}
        className="h-auto border-none px-0 font-serif text-2xl font-semibold shadow-none focus-visible:ring-0 md:text-3xl"
      />

      <DocumentEditor
        initialContent={initialContent}
        content={content}
        onChange={(next) => {
          const withAttrs = withDocAttrs(doc, next);
          setContent(withAttrs);
          recheckCitations(withAttrs);
        }}
        mode="draft"
        kind={details.kind}
        draftId={draftId}
        filedExhibits={details.filedExhibits}
        filerName={details.filerName}
        collaboration={{ doc, provider, user: details.self }}
      />
    </>
  );
}

export function DraftEditor(details: DraftDetails) {
  const { doc, provider, state, hasUnsynced } = useDraftDoc(details.draftId);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsynced) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsynced]);

  return (
    <div className="flex flex-col gap-4">
      {state === "denied" ? (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>You can&apos;t edit this draft</AlertTitle>
          <AlertDescription>It may have been deleted, or your access has ended.</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="outline" render={<Link href="/drafts" />} nativeButton={false}>
              Drafts
            </Button>
          </AlertAction>
        </Alert>
      ) : doc && provider ? (
        <SharedDraft doc={doc} provider={provider} state={state} details={details} />
      ) : (
        <div className="flex items-center gap-3">
          <BackLink href="/drafts">Drafts</BackLink>
          <SaveStatus state={state} />
        </div>
      )}
    </div>
  );
}

"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Copy,
  Heading,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo,
  Strikethrough,
  Underline,
  Undo,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { parseBbCode } from "@/bbcode/parse";
import { segment } from "@/bbcode/segment";
import { Segments } from "@/components/bbcode/render";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveDraft } from "@/drafting/actions";
import { toBbCode } from "@/drafting/bbcode";
import { draftExtensions } from "@/drafting/extensions";

const SAVE_DELAY_MS = 1_000;

type SaveState = "saved" | "unsaved" | "saving" | "conflict" | "error";

const SAVE_LABELS: Record<SaveState, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  conflict: "Not saved",
  error: "Couldn't save. Retrying when you next type.",
};

type View = "write" | "preview" | "bbcode";

function ToolButton({ label, isActive, onClick, children }: { label: string; isActive?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant={isActive ? "secondary" : "ghost"}
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={isActive}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      heading: current.isActive("heading"),
      quote: current.isActive("blockquote"),
      bullet: current.isActive("bulletList"),
      ordered: current.isActive("orderedList"),
      link: current.isActive("link"),
      center: current.isActive({ align: "center" }),
      right: current.isActive({ align: "right" }),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  const align = (value: string) => chain().updateAttributes("paragraph", { align: value }).updateAttributes("heading", { align: value }).run();

  const toggleLink = () => {
    if (state.link) {
      chain().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = window.prompt("Link address (https://…)");
    if (href && /^https?:\/\//i.test(href)) chain().extendMarkRange("link").setLink({ href }).run();
  };

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b px-2 py-1">
      <ToolButton label="Bold" isActive={state.bold} onClick={() => chain().toggleBold().run()}><Bold /></ToolButton>
      <ToolButton label="Italic" isActive={state.italic} onClick={() => chain().toggleItalic().run()}><Italic /></ToolButton>
      <ToolButton label="Underline" isActive={state.underline} onClick={() => chain().toggleUnderline().run()}><Underline /></ToolButton>
      <ToolButton label="Strikethrough" isActive={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough /></ToolButton>
      <ToolButton label="Link" isActive={state.link} onClick={toggleLink}><LinkIcon /></ToolButton>
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <ToolButton label="Heading" isActive={state.heading} onClick={() => chain().toggleHeading({ level: 1 }).run()}><Heading /></ToolButton>
      <ToolButton label="Quote" isActive={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote /></ToolButton>
      <ToolButton label="Bulleted list" isActive={state.bullet} onClick={() => chain().toggleBulletList().run()}><List /></ToolButton>
      <ToolButton label="Numbered list" isActive={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered /></ToolButton>
      <ToolButton label="Horizontal line" onClick={() => chain().setHorizontalRule().run()}><Minus /></ToolButton>
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <ToolButton label="Align left" isActive={!state.center && !state.right} onClick={() => align("left")}><AlignLeft /></ToolButton>
      <ToolButton label="Centre" isActive={state.center} onClick={() => align("center")}><AlignCenter /></ToolButton>
      <ToolButton label="Align right" isActive={state.right} onClick={() => align("right")}><AlignRight /></ToolButton>
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <ToolButton label="Undo" onClick={() => state.canUndo && chain().undo().run()}><Undo /></ToolButton>
      <ToolButton label="Redo" onClick={() => state.canRedo && chain().redo().run()}><Redo /></ToolButton>
    </div>
  );
}

function Preview({ bbcode }: { bbcode: string }) {
  const segments = useMemo(() => segment(parseBbCode(bbcode)), [bbcode]);
  return (
    <div role="region" aria-label="Forum preview" className="bb-content px-5 py-4">
      <Segments segments={segments} context={{ isAmendmentMaterial: false, postUrl: "", anchorFor: () => undefined }} />
    </div>
  );
}

function CopyBbCode({ bbcode }: { bbcode: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(bbcode);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
      {copied ? "Copied" : "Copy BBCode"}
    </Button>
  );
}

export function DraftEditor({
  draftId,
  initialTitle,
  initialContent,
  initialRevision,
}: {
  draftId: number;
  initialTitle: string;
  initialContent: JSONContent;
  initialRevision: number;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [view, setView] = useState<View>("write");
  const revision = useRef(initialRevision);
  const latest = useRef({ title: initialTitle, content: initialContent });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasConflict = useRef(false);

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
    if (next.content !== undefined) setContent(next.content);
    if (hasConflict.current) return;
    setSaveState("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  };

  const editor = useEditor({
    extensions: draftExtensions(),
    content: initialContent,
    immediatelyRender: false,
    // Typing "1. " or "> " must stay as typed, because filings number their own paragraphs.
    enableInputRules: false,
    editorProps: { attributes: { class: "draft-editor bb-content", "aria-label": "Draft text" } },
    onUpdate: ({ editor: current }) => change({ content: current.getJSON() }),
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saveState === "unsaved" || saveState === "saving") event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const bbcode = useMemo(() => toBbCode(content), [content]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/drafts" className="text-sm text-muted-foreground hover:text-foreground">
          ← Drafts
        </Link>
        <p role="status" className="ml-auto text-sm text-muted-foreground">
          {SAVE_LABELS[saveState]}
        </p>
        <CopyBbCode bbcode={bbcode} />
      </div>

      {saveState === "conflict" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/50 px-4 py-3 text-sm">
          <span>This draft changed in another tab. Reload to see the latest version. Changes made here since then won&apos;t be saved.</span>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      )}

      <Input
        aria-label="Title"
        value={title}
        maxLength={200}
        onChange={(event) => change({ title: event.target.value })}
        className="h-auto border-none px-0 font-serif text-2xl font-semibold shadow-none focus-visible:ring-0 md:text-3xl"
      />

      <div className="flex gap-1" role="tablist" aria-label="View">
        {(["write", "preview", "bbcode"] as const).map((key) => (
          <Button
            key={key}
            role="tab"
            aria-selected={view === key}
            variant={view === key ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setView(key)}
          >
            {key === "write" ? "Write" : key === "preview" ? "Forum preview" : "BBCode"}
          </Button>
        ))}
      </div>

      <div className="min-h-[60svh] rounded-xl border bg-card shadow-sm">
        <div hidden={view !== "write"}>
          {editor && <Toolbar editor={editor} />}
          <EditorContent editor={editor} />
        </div>
        {view === "preview" && <Preview bbcode={bbcode} />}
        {view === "bbcode" && (
          <pre className="px-5 py-4 text-sm break-all whitespace-pre-wrap">{bbcode}</pre>
        )}
      </div>
    </div>
  );
}

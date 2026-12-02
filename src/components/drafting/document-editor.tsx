"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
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
import { type ReactNode, useMemo, useState } from "react";
import { parseBbCode } from "@/bbcode/parse";
import { segment } from "@/bbcode/segment";
import { Segments } from "@/components/bbcode/render";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field as FormField, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { toBbCode } from "@/drafting/bbcode";
import { DRAFT_COLORS } from "@/drafting/colors";
import { type AnswerMark, draftExtensions, FIELD_KEYS, type FieldKey } from "@/drafting/extensions";

export type EditorMode = "draft" | "template";
type View = "write" | "preview" | "bbcode";

const FIELD_NAMES: Record<FieldKey, string> = {
  court: "Court (FEDERAL)",
  court_name: "Court name (Federal Court)",
  case_name: "Case name (A v. B)",
  case_number: "Case number",
  plaintiff: "Plaintiff",
  defendant: "Defendant",
  filer: "Reader's Name for filings",
  day: "Day (today when copied)",
  month: "Month (today when copied)",
  year: "Year (today when copied)",
  text: "Text the Reader writes",
};

function ToolButton({ label, isActive, onClick, children }: { label: string; isActive?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant={isActive ? "secondary" : "ghost"}
      size={typeof children === "string" ? "sm" : "icon-sm"}
      aria-label={typeof children === "string" ? undefined : label}
      title={label}
      aria-pressed={isActive}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-border" aria-hidden />;

function AnswerTools({ editor }: { editor: Editor }) {
  const answer = useEditorState({
    editor,
    selector: ({ editor: current }) => (current.getAttributes("paragraph").answer ?? null) as AnswerMark | null,
  });
  const chain = () => editor.chain().focus();
  const setAnswer = (value: AnswerMark | null) => chain().updateAttributes("paragraph", { answer: value }).run();
  const markSelection = (color: string) => chain().setMark("bold").setMark("textColor", { color }).run();
  return (
    <>
      <Divider />
      <span className="px-1 text-xs text-muted-foreground">Fact:</span>
      <ToolButton label="Admit this fact (bold green)" isActive={answer === "admit"} onClick={() => setAnswer("admit")}>Admit</ToolButton>
      <ToolButton label="Deny this fact (bold red)" isActive={answer === "deny"} onClick={() => setAnswer("deny")}>Deny</ToolButton>
      <ToolButton label="Admit part and deny part" isActive={answer === "part"} onClick={() => setAnswer("part")}>In part</ToolButton>
      {answer && <ToolButton label="Clear" onClick={() => setAnswer(null)}>Clear</ToolButton>}
      {answer === "part" && (
        <>
          <ToolButton label="Admit the selected words" onClick={() => markSelection(DRAFT_COLORS.green)}>Admit selection</ToolButton>
          <ToolButton label="Deny the selected words" onClick={() => markSelection(DRAFT_COLORS.red)}>Deny selection</ToolButton>
        </>
      )}
    </>
  );
}

function Toolbar({ editor, mode, kind, onInsertField }: { editor: Editor; mode: EditorMode; kind: string | null; onInsertField: () => void }) {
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
    }),
  });
  const chain = () => editor.chain().focus();
  const align = (value: string) =>
    chain().updateAttributes("paragraph", { align: value }).updateAttributes("heading", { align: value }).run();

  const toggleLink = () => {
    if (state.link) {
      chain().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = window.prompt("Link address (https://…)");
    if (href && /^https?:\/\//i.test(href)) chain().extendMarkRange("link").setLink({ href }).run();
  };

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-14 z-[5] flex flex-wrap items-center gap-0.5 rounded-t-xl border-b bg-card px-2 py-1">
      <ToolButton label="Bold" isActive={state.bold} onClick={() => chain().toggleBold().run()}><Bold /></ToolButton>
      <ToolButton label="Italic" isActive={state.italic} onClick={() => chain().toggleItalic().run()}><Italic /></ToolButton>
      <ToolButton label="Underline" isActive={state.underline} onClick={() => chain().toggleUnderline().run()}><Underline /></ToolButton>
      <ToolButton label="Strikethrough" isActive={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough /></ToolButton>
      <ToolButton label="Link" isActive={state.link} onClick={toggleLink}><LinkIcon /></ToolButton>
      <Divider />
      <ToolButton label="Heading" isActive={state.heading} onClick={() => chain().toggleHeading({ level: 1 }).run()}><Heading /></ToolButton>
      <ToolButton label="Quote" isActive={state.quote} onClick={() => chain().toggleBlockquote().run()}><Quote /></ToolButton>
      <ToolButton label="Bulleted list" isActive={state.bullet} onClick={() => chain().toggleBulletList().run()}><List /></ToolButton>
      <ToolButton label="Numbered list" isActive={state.ordered} onClick={() => chain().toggleOrderedList().run()}><ListOrdered /></ToolButton>
      <ToolButton label="Horizontal line" onClick={() => chain().setHorizontalRule().run()}><Minus /></ToolButton>
      <Divider />
      <ToolButton label="Align left" isActive={!state.center && !state.right} onClick={() => align("left")}><AlignLeft /></ToolButton>
      <ToolButton label="Centre" isActive={state.center} onClick={() => align("center")}><AlignCenter /></ToolButton>
      <ToolButton label="Align right" isActive={state.right} onClick={() => align("right")}><AlignRight /></ToolButton>
      <Divider />
      <ToolButton label="Undo" onClick={() => chain().undo().run()}><Undo /></ToolButton>
      <ToolButton label="Redo" onClick={() => chain().redo().run()}><Redo /></ToolButton>
      {mode === "template" && (
        <>
          <Divider />
          <ToolButton label="Insert a fill-in field" onClick={onInsertField}><Braces /></ToolButton>
        </>
      )}
      {kind === "answer" && <AnswerTools editor={editor} />}
    </div>
  );
}

type FieldEdit = { pos: number | null; key: FieldKey; label: string; value: string };

function FieldDialog({ edit, mode, onClose, onSave }: { edit: FieldEdit | null; mode: EditorMode; onClose: () => void; onSave: (edit: FieldEdit) => void }) {
  const [draft, setDraft] = useState<FieldEdit | null>(edit);
  const [shown, setShown] = useState(edit);
  if (edit !== shown) {
    setShown(edit);
    setDraft(edit);
  }
  return (
    <Dialog open={edit !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {draft && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              onSave(draft);
            }}
          >
            <DialogHeader>
              <DialogTitle>{mode === "template" ? "Fill-in field" : draft.label}</DialogTitle>
            </DialogHeader>
            {mode === "template" && (
              <>
                <FormField>
                  <FieldLabel htmlFor="field-key">Filled in with</FieldLabel>
                  <NativeSelect
                    id="field-key"
                    value={draft.key}
                    onChange={(event) => setDraft({ ...draft, key: event.target.value as FieldKey })}
                  >
                    {FIELD_KEYS.map((key) => (
                      <NativeSelectOption key={key} value={key}>
                        {FIELD_NAMES[key]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="field-label">Label shown until filled in</FieldLabel>
                  <Input id="field-label" value={draft.label} maxLength={200} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
                </FormField>
              </>
            )}
            {mode === "draft" && (
              <FormField>
                <FieldLabel htmlFor="field-value" className="sr-only">
                  {draft.label}
                </FieldLabel>
                <Input
                  id="field-value"
                  autoFocus
                  value={draft.value}
                  maxLength={2_000}
                  placeholder={draft.label}
                  onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                />
              </FormField>
            )}
            <DialogFooter>
              <Button type="submit">{draft.pos === null ? "Insert" : "Done"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Preview({ content }: { content: JSONContent }) {
  const segments = useMemo(() => segment(parseBbCode(toBbCode(content))), [content]);
  return (
    <div role="region" aria-label="Forum preview" className="bb-content px-5 py-4">
      <Segments segments={segments} context={{ isAmendmentMaterial: false, postUrl: "", anchorFor: () => undefined }} />
    </div>
  );
}

/**
 * The editor for Drafts and templates, with Write, Forum preview and BBCode
 * views. In a Draft, clicking a Fill-in field fills it in; in a template,
 * fields can be inserted and changed.
 */
export function DocumentEditor({
  initialContent,
  content,
  onChange,
  mode,
  kind = null,
}: {
  initialContent: JSONContent;
  content: JSONContent;
  onChange: (content: JSONContent) => void;
  mode: EditorMode;
  kind?: string | null;
}) {
  const [view, setView] = useState<View>("write");
  const [fieldEdit, setFieldEdit] = useState<FieldEdit | null>(null);

  const editor = useEditor({
    extensions: draftExtensions(),
    content: initialContent,
    immediatelyRender: false,
    // Only "1. " starts something: a numbered list, which is copied as typed numbers.
    enableInputRules: ["orderedList"],
    editorProps: {
      attributes: { class: "draft-editor bb-content", "aria-label": mode === "draft" ? "Draft text" : "Template text" },
      handleClickOn: (_view, _clickPos, node, nodePos) => {
        if (node.type.name !== "field") return false;
        setFieldEdit({ pos: nodePos, key: node.attrs.key, label: node.attrs.label, value: node.attrs.value });
        return true;
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
  });

  const saveField = (edit: FieldEdit) => {
    setFieldEdit(null);
    if (!editor) return;
    const attrs = { key: edit.key, label: edit.label.trim() || "text", value: mode === "draft" ? edit.value.trim() : "" };
    if (edit.pos === null) {
      editor.chain().focus().insertContent({ type: "field", attrs }).run();
      return;
    }
    const pos = edit.pos;
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        const node = tr.doc.nodeAt(pos);
        if (node?.type.name !== "field") return false;
        // In a Draft, filled-in writing becomes ordinary text the Reader can keep editing.
        if (mode === "draft" && attrs.key === "text" && attrs.value) {
          tr.replaceWith(pos, pos + node.nodeSize, tr.doc.type.schema.text(attrs.value, node.marks));
          return true;
        }
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
        return true;
      })
      .run();
  };

  return (
    <div className="flex flex-col gap-3">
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
          {editor && (
            <Toolbar
              editor={editor}
              mode={mode}
              kind={kind}
              onInsertField={() => setFieldEdit({ pos: null, key: "text", label: "", value: "" })}
            />
          )}
          <EditorContent editor={editor} />
        </div>
        {view === "preview" && <Preview content={content} />}
        {view === "bbcode" && <pre className="px-5 py-4 text-sm break-all whitespace-pre-wrap">{toBbCode(content)}</pre>}
      </div>
      <FieldDialog edit={fieldEdit} mode={mode} onClose={() => setFieldEdit(null)} onSave={saveField} />
    </div>
  );
}

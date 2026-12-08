"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { liftListItem, sinkListItem } from "@tiptap/pm/schema-list";
import { type EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BookMarked,
  Braces,
  ChevronDown,
  CircleAlert,
  FilePen,
  Italic,
  Link as LinkIcon,
  ListRestart,
  Minus,
  Paperclip,
  PenLine,
  Plus,
  Redo,
  Scale,
  Strikethrough,
  Tags,
  Underline,
  Undo,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToolButton } from "./tool-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CitationTarget } from "@/content/citations";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle } from "@/components/ui/popover";
import { FieldDescription, FieldError, Field as FormField, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OptionCombobox } from "@/components/option-combobox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { amendmentsIn, updateBill } from "@/drafting/amendments";
import { type AmendableAct, amendableAct } from "@/drafting/cite-actions";
import { toBbCode } from "@/drafting/bbcode";
import { draftExtensions, FIELD_KEYS, type FieldKey, fieldChoices } from "@/drafting/extensions";
import { listPlaceholders, needsFilling } from "@/drafting/fields";
import { addParty, captionParties, type Counsel, hasPartiesList, setCounsel, syncParties } from "@/drafting/parties";
import { isLegislation, isTemplateKind } from "@/drafting/kinds";
import { findShortTitleClause, setShortTitles } from "@/drafting/short-titles";
import { AmendDialog } from "./amend-dialog";
import { AmendPicker } from "./amend-picker";
import { ANSWER_BUTTONS, answerButtons } from "./answer-buttons";
import { CitationPicker } from "./citation-picker";
import {
  addExhibit,
  addRepresentation,
  DraftPreview,
  ExhibitHover,
  type ExhibitOptions,
  finishUpload,
  renumberExhibits,
  selectExhibitBody,
} from "./exhibit-tools";

export type EditorMode = "draft" | "template";
type View = "write" | "preview" | "bbcode";

/** Where the exhibit holding the cursor starts, for renaming it from the keyboard. */
function exhibitAround(state: EditorState): number | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "exhibit") return $from.before(depth);
  }
  return null;
}

const VIEWS: [View, string][] = [
  ["write", "Write"],
  ["preview", "Forum preview"],
  ["bbcode", "BBCode"],
];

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
  filing: "Filing responded to (MOTION TO DISMISS)",
  office: "Office (Representative or Senator)",
  text: "Text the reader writes",
};

/** Cancel and the form's own verb, at the foot of an editor popover. */
function FormActions({ submit, onCancel }: { submit: string; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" size="sm">
        {submit}
      </Button>
    </div>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-border" aria-hidden />;

function LinkDialog({
  at,
  editor,
  onClose,
  onAdd,
}: {
  at: { anchor: Anchor; hasText: boolean } | null;
  editor: Editor;
  onClose: () => void;
  onAdd: (href: string, text: string) => void;
}) {
  const [href, setHref] = useState("");
  const [text, setText] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);
  const close = () => {
    setHref("");
    setText("");
    setIsInvalid(false);
    onClose();
  };
  return (
    <Popover open={at !== null} onOpenChange={(open) => !open && close()} modal="trap-focus">
      <PopoverContent anchor={at?.anchor} align="start" className="w-80" finalFocus={() => editor.view.dom}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const address = href.trim();
            if (!/^https?:\/\/\S+$/i.test(address)) {
              setIsInvalid(true);
              return;
            }
            onAdd(address, text.trim());
            setHref("");
            setText("");
            setIsInvalid(false);
          }}
        >
          <PopoverHeader>
            <PopoverTitle>Add a link</PopoverTitle>
          </PopoverHeader>
          <FormField data-invalid={isInvalid || undefined}>
            <FieldLabel htmlFor="link-href">Address</FieldLabel>
            <Input
              id="link-href"
              type="url"
              autoFocus
              placeholder="https://www.democracycraft.net/…"
              aria-invalid={isInvalid || undefined}
              value={href}
              onChange={(event) => {
                setHref(event.target.value);
                setIsInvalid(false);
              }}
            />
            {isInvalid && <FieldError>Links must start with https:// or http://.</FieldError>}
          </FormField>
          {!at?.hasText && (
            <FormField>
              <FieldLabel htmlFor="link-text">Text</FieldLabel>
              <Input id="link-text" placeholder="The address, if left empty" value={text} onChange={(event) => setText(event.target.value)} />
            </FormField>
          )}
          <FormActions submit="Add link" onCancel={close} />
        </form>
      </PopoverContent>
    </Popover>
  );
}

function RepresentationDialog({
  open,
  anchor,
  editor,
  filerName,
  onClose,
  onSave,
}: {
  open: boolean;
  anchor: Anchor;
  editor: Editor | null;
  filerName: string;
  onClose: () => void;
  onSave: (counsel: Counsel | null) => void;
}) {
  const sides = editor && open ? captionParties(editor.state.doc) : [];
  const [side, setSide] = useState("");
  const [name, setName] = useState(filerName);
  const [firm, setFirm] = useState("");
  const chosen = sides.some((item) => item.key === side) ? side : (sides[0]?.key ?? "");
  return (
    <Popover open={open} onOpenChange={(isOpen) => !isOpen && onClose()} modal="trap-focus">
      <PopoverContent anchor={anchor} align="start" className="w-80" finalFocus={() => editor?.view.dom ?? true}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(sides.length > 0 && name.trim() ? { side: chosen, name: name.trim(), firm: firm.trim() } : null);
          }}
        >
          <PopoverHeader>
            <PopoverTitle>Proof of representation</PopoverTitle>
          </PopoverHeader>
          <FieldDescription>
            Adds a Proof of Representation spoiler for your screenshot
            {sides.length > 0 ? ", and says who you represent in the Parties list." : "."}
          </FieldDescription>
          {sides.length > 0 && (
            <>
              <FormField>
                <FieldLabel htmlFor="counsel-side">You represent</FieldLabel>
                <OptionCombobox
                  id="counsel-side"
                  autoFocus
                  className="w-full"
                  value={chosen}
                  onValueChange={setSide}
                  options={sides.map((item) => ({ value: item.key, label: item.label }))}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="counsel-name">Counsel</FieldLabel>
                <Input id="counsel-name" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="counsel-firm">Firm</FieldLabel>
                <Input id="counsel-firm" placeholder="Optional" value={firm} maxLength={100} onChange={(event) => setFirm(event.target.value)} />
              </FormField>
            </>
          )}
          <FormActions submit={sides.length > 0 ? "Add counsel" : "Add proof"} onCancel={onClose} />
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Shown once the Draft has an exhibit. */
function AddPartyDialog({
  open,
  anchor,
  editor,
  onClose,
  onAdd,
}: {
  open: boolean;
  anchor: Anchor;
  editor: Editor | null;
  onClose: () => void;
  onAdd: (name: string, role: string) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const close = () => {
    setName("");
    setRole("");
    onClose();
  };
  return (
    <Popover open={open} onOpenChange={(isOpen) => !isOpen && close()} modal="trap-focus">
      <PopoverContent anchor={anchor} align="start" className="w-80" finalFocus={() => editor?.view.dom ?? true}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            onAdd(name.trim(), role.trim());
            setName("");
            setRole("");
          }}
        >
          <PopoverHeader>
            <PopoverTitle>Add a party</PopoverTitle>
          </PopoverHeader>
          <FormField>
            <FieldLabel htmlFor="party-name">Name</FieldLabel>
            <Input id="party-name" autoFocus value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
          </FormField>
          <FormField>
            <FieldLabel htmlFor="party-role">Role</FieldLabel>
            <Input
              id="party-role"
              list="party-roles"
              placeholder="Such as Defendant or Witness"
              value={role}
              maxLength={100}
              onChange={(event) => setRole(event.target.value)}
            />
            <datalist id="party-roles">
              {["Plaintiff", "Prosecution", "Defendant", "Witness", "Counsel for the Plaintiff", "Counsel for the Defendant"].map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </FormField>
          <FormActions submit="Add party" onCancel={close} />
        </form>
      </PopoverContent>
    </Popover>
  );
}

type BlockStyle = { key: string; label: string };

const BLOCK_STYLES: BlockStyle[] = [
  { key: "text", label: "Text" },
  { key: "heading", label: "Heading" },
  { key: "quote", label: "Quote" },
  { key: "bullet", label: "Bulleted list" },
  { key: "ordered", label: "Numbered list" },
];

const LEGISLATION_STYLES: BlockStyle[] = [
  { key: "part", label: "Part" },
  { key: "section", label: "Section" },
  { key: "clauses", label: "Clauses (1)(a)(i)" },
];

const ALIGNMENTS = [
  { key: "left", label: "Align left", icon: AlignLeft },
  { key: "center", label: "Align centre", icon: AlignCenter },
  { key: "right", label: "Align right", icon: AlignRight },
] as const;

/** The style of the block the cursor is in, most specific first. */
function currentStyle(editor: Editor): string {
  const division = editor.getAttributes("paragraph").division;
  if (division === "part" || division === "section") return division;
  if (editor.isActive("orderedList", { clauses: true })) return "clauses";
  if (editor.isActive("orderedList")) return "ordered";
  if (editor.isActive("bulletList")) return "bullet";
  if (editor.isActive("blockquote")) return "quote";
  if (editor.isActive("heading")) return "heading";
  return "text";
}

function applyStyle(editor: Editor, key: string) {
  const chain = () => editor.chain().focus();
  const current = currentStyle(editor);
  if (key === current) return;
  switch (key) {
    case "text":
      chain().clearNodes().updateAttributes("paragraph", { division: null }).run();
      return;
    case "heading":
      chain().clearNodes().setHeading({ level: 1 }).run();
      return;
    case "quote":
      chain().clearNodes().setBlockquote().run();
      return;
    case "bullet":
      chain().toggleBulletList().run();
      return;
    case "ordered":
      if (current === "clauses") chain().updateAttributes("orderedList", { clauses: false }).run();
      else chain().toggleOrderedList().run();
      return;
    case "clauses":
      if (current === "ordered") chain().updateAttributes("orderedList", { clauses: true }).run();
      else chain().toggleOrderedList().updateAttributes("orderedList", { clauses: true }).run();
      return;
    case "part":
    case "section":
      chain().clearNodes().setParagraph().updateAttributes("paragraph", { division: key }).run();
  }
}

type InsertAction = { label: string; icon: React.ComponentType; onClick: () => void };

function Toolbar({
  editor,
  mode,
  kind,
  onInsertField,
  onCite,
  onAmend,
  onShortTitles,
  onAddExhibit,
  onRenumberExhibits,
  onRenameExhibit,
  onRepresent,
  onAddParty,
}: {
  editor: Editor;
  mode: EditorMode;
  kind: string | null;
  onInsertField: () => void;
  onCite: () => void;
  onAmend: () => void;
  onShortTitles: () => void;
  onAddExhibit: (() => void) | null;
  onRenumberExhibits: () => void;
  onRenameExhibit: (pos: number) => void;
  onRepresent: (() => void) | null;
  onAddParty: () => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      let hasExhibits = false;
      current.state.doc.descendants((node) => {
        if (node.type.name === "exhibit") hasExhibits = true;
        return !hasExhibits && node.type.name !== "exhibit";
      });
      return {
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        link: current.isActive("link"),
        style: currentStyle(current),
        align: current.isActive({ align: "center" }) ? "center" : current.isActive({ align: "right" }) ? "right" : "left",
        hasExhibits,
        hasPartiesList: hasPartiesList(current.state.doc),
        inAmendment: current.isActive("amendment"),
        reworded: current.isActive("change", { kind: "reworded" }),
        hasSelection: !current.state.selection.empty,
      };
    },
  });
  const chain = () => editor.chain().focus();
  const isLaw = Boolean(kind && isTemplateKind(kind) && isLegislation(kind));
  const styles = isLaw ? [...BLOCK_STYLES, ...LEGISLATION_STYLES] : BLOCK_STYLES;
  const styleLabel = styles.find((style) => style.key === state.style)?.label ?? "Text";
  const alignment = ALIGNMENTS.find((item) => item.key === state.align) ?? ALIGNMENTS[0];
  const align = (value: string) =>
    chain().updateAttributes("paragraph", { align: value }).updateAttributes("heading", { align: value }).run();
  const backToEditor = () => editor.view.dom;
  // A menu's choice runs once the menu has closed and given focus back to the editor.
  const pending = useRef<(() => void) | null>(null);
  const later = (action: () => void) => () => {
    pending.current = action;
  };
  const runPending = (open: boolean) => {
    if (open || !pending.current) return;
    const action = pending.current;
    pending.current = null;
    action();
  };

  const insertPartiesList = () =>
    chain()
      .insertContent({
        type: "orderedList",
        attrs: { parties: true },
        content: [{ type: "listItem", content: [{ type: "paragraph", attrs: { party: "plaintiff" } }] }],
      })
      .run();
  // Read when the menu opens: on phones the editor's selection can move once the menu takes focus.
  const [exhibitPos, setExhibitPos] = useState<number | null>(null);
  const inserts: InsertAction[] = [
    ...(onAddExhibit ? [{ label: "New exhibit (or paste an image)", icon: Paperclip, onClick: onAddExhibit }] : []),
    ...(exhibitPos !== null ? [{ label: "Rename this exhibit", icon: PenLine, onClick: () => onRenameExhibit(exhibitPos) }] : []),
    ...(onAddExhibit && state.hasExhibits ? [{ label: "Renumber exhibits in order", icon: ListRestart, onClick: onRenumberExhibits }] : []),
    ...(onRepresent ? [{ label: "Proof of representation", icon: Scale, onClick: onRepresent }] : []),
    ...(mode === "draft" && state.hasPartiesList ? [{ label: "Add a party", icon: UserPlus, onClick: onAddParty }] : []),
    ...(mode === "template" && !state.hasPartiesList
      ? [{ label: "Parties list, filled from the caption", icon: UserPlus, onClick: insertPartiesList }]
      : []),
    ...(isLaw ? [{ label: "Amend an Act", icon: FilePen, onClick: onAmend }] : []),
    ...(isLaw && mode === "draft" ? [{ label: "Short Titles", icon: Tags, onClick: onShortTitles }] : []),
    ...(mode === "template" ? [{ label: "Fill-in field", icon: Braces, onClick: onInsertField }] : []),
    { label: "Horizontal line", icon: Minus, onClick: () => chain().setHorizontalRule().run() },
  ];

  const [linkAt, setLinkAt] = useState<{ anchor: Anchor; hasText: boolean } | null>(null);

  const toggleLink = () => {
    if (state.link) {
      chain().extendMarkRange("link").unsetLink().run();
      return;
    }
    const { from, empty } = editor.state.selection;
    setLinkAt({ anchor: anchorAt(editor.view, from), hasText: !empty });
  };

  const addLink = (href: string, text: string) => {
    setLinkAt(null);
    if (linkAt?.hasText) {
      chain().extendMarkRange("link").setLink({ href }).run();
      return;
    }
    // With nothing selected, the link is inserted as new text.
    chain()
      .insertContent({ type: "text", text: text || href, marks: [{ type: "link", attrs: { href } }] })
      .unsetMark("link")
      .run();
  };

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-(--header-height) z-[5] flex flex-wrap items-center gap-0.5 border-b bg-card px-2 py-1">
      <DropdownMenu onOpenChangeComplete={runPending}>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="w-36 justify-between" aria-label={`Style: ${styleLabel}`} />}>
          <span className="truncate">{styleLabel}</span>
          <ChevronDown data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent finalFocus={backToEditor} className="w-48">
          <DropdownMenuRadioGroup value={state.style} onValueChange={(value: string) => later(() => applyStyle(editor, value))()}>
            {styles.map((style) => (
              <DropdownMenuRadioItem key={style.key} value={style.key} closeOnClick>{style.label}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Divider />
      <ToolButton label="Bold" shortcut={["Mod", "B"]} isActive={state.bold} onClick={() => chain().toggleBold().run()}><Bold /></ToolButton>
      <ToolButton label="Italic" shortcut={["Mod", "I"]} isActive={state.italic} onClick={() => chain().toggleItalic().run()}><Italic /></ToolButton>
      <ToolButton label="Underline" shortcut={["Mod", "U"]} isActive={state.underline} onClick={() => chain().toggleUnderline().run()}><Underline /></ToolButton>
      <ToolButton label="Strikethrough" shortcut={["Mod", "Shift", "S"]} isActive={state.strike} onClick={() => chain().toggleStrike().run()}><Strikethrough /></ToolButton>
      <ToolButton label="Link" isActive={state.link} onClick={toggleLink}><LinkIcon /></ToolButton>
      <ToolButton label="Insert a citation" shortcut={["[["]} onClick={onCite}><BookMarked /></ToolButton>
      <DropdownMenu onOpenChangeComplete={runPending}>
        <Hint label="Alignment">
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Alignment" />}>
            <alignment.icon />
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent finalFocus={backToEditor} className="w-40">
          <DropdownMenuRadioGroup value={state.align} onValueChange={(value: string) => later(() => align(value))()}>
            {ALIGNMENTS.map((item) => (
              <DropdownMenuRadioItem key={item.key} value={item.key} closeOnClick>{item.label}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Divider />
      <DropdownMenu onOpenChange={(open) => open && setExhibitPos(exhibitAround(editor.state))} onOpenChangeComplete={runPending}>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
          <Plus data-icon="inline-start" />
          Insert
        </DropdownMenuTrigger>
        <DropdownMenuContent finalFocus={backToEditor} className="w-64">
          <DropdownMenuGroup>
            {inserts.map((item) => (
              <DropdownMenuItem key={item.label} onClick={later(item.onClick)}>
                <item.icon />
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {state.inAmendment && (
        <ToolButton
          label="Mark the selected words as reworded (yellow)"
          isActive={state.reworded}
          disabled={!state.hasSelection}
          onClick={() => chain().setMark("change", { kind: "reworded" }).run()}
        >
          Mark reworded
        </ToolButton>
      )}
      <span className="ml-auto flex">
        <ToolButton label="Undo" shortcut={["Mod", "Z"]} onClick={() => chain().undo().run()}><Undo /></ToolButton>
        <ToolButton label="Redo" shortcut={["Mod", "Shift", "Z"]} onClick={() => chain().redo().run()}><Redo /></ToolButton>
      </span>
      <LinkDialog at={linkAt} editor={editor} onClose={() => setLinkAt(null)} onAdd={addLink} />
    </div>
  );
}

/** Tab and Shift+Tab move a list item in and out a level, as in a word processor, before moving between fields. */
function indentListItem(view: EditorView, outdent: boolean): boolean {
  const { state } = view;
  const itemType = state.schema.nodes.listItem;
  const { $from } = state.selection;
  let items = 0;
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type === itemType) items++;
  if (items === 0) return false;
  if (outdent) return items > 1 && liftListItem(itemType)(state, view.dispatch);
  return sinkListItem(itemType)(state, view.dispatch);
}

export type Anchor = React.ComponentProps<typeof PopoverContent>["anchor"];

type FieldEdit = { pos: number | null; key: FieldKey; label: string; value: string; choices: string[] };

const fieldEditFor = (node: PmNode, pos: number): FieldEdit => ({
  pos,
  key: node.attrs.key,
  label: node.attrs.label,
  value: node.attrs.value,
  choices: fieldChoices(node.attrs),
});

/**
 * The field Tab moves to from the selection, wrapping around: in a Draft, the
 * next one still to fill in; in a template, the next one of all.
 */
function nextField(state: EditorState, mode: EditorMode, backwards: boolean): number | null {
  const targets: number[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "field" && (mode === "template" || needsFilling(node.attrs))) targets.push(pos);
    if (mode === "draft" && node.attrs.placeholder && node.content.size === 0) targets.push(pos);
  });
  const { from, to } = state.selection;
  if (backwards) return targets.findLast((pos) => pos < from) ?? targets.at(-1) ?? null;
  return targets.find((pos) => pos >= to) ?? targets[0] ?? null;
}

/** Places a popover at a position in the text, following it as the page scrolls. */
const anchorAt = (view: EditorView, pos: number): Anchor => ({
  getBoundingClientRect: () => {
    const { left, top, bottom } = view.coordsAtPos(Math.min(pos, view.state.doc.content.size));
    return new DOMRect(left, top, 0, bottom - top);
  },
});

type ClickOn = (view: EditorView, node: PmNode, nodePos: number, event: MouseEvent) => boolean;

/**
 * ProseMirror ignores the mouse events that follow a touch, so a tap never
 * reaches handleClickOn. This runs the handler for a tap the same way, from
 * the tapped node out to the document.
 */
function tapOn(view: EditorView, event: MouseEvent, onClickOn: ClickOn): boolean {
  if (!("pointerType" in event) || event.pointerType !== "touch") return false;
  const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (!at || at.inside < 0) return false;
  const $pos = view.state.doc.resolve(at.inside);
  const tapped = $pos.nodeAfter;
  if (tapped && onClickOn(view, tapped, at.inside, event)) return true;
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (onClickOn(view, $pos.node(depth), $pos.before(depth), event)) return true;
  }
  return false;
}

const cleanChoices = (choices: string[]) => choices.map((choice) => choice.trim()).filter(Boolean);

function FieldDialog({
  edit,
  mode,
  editor,
  anchor,
  onClose,
  onSave,
}: {
  edit: FieldEdit | null;
  mode: EditorMode;
  editor: Editor | null;
  anchor: Anchor;
  onClose: () => void;
  onSave: (edit: FieldEdit) => void;
}) {
  const [draft, setDraft] = useState<FieldEdit | null>(edit);
  const [shown, setShown] = useState(edit);
  if (edit !== shown) {
    setShown(edit);
    setDraft(edit);
  }
  return (
    <Popover open={edit !== null} onOpenChange={(open) => !open && onClose()} modal="trap-focus">
      {/* Back to the editor, so Tab moves on to the next field. */}
      <PopoverContent anchor={anchor} align="start" className="w-80" finalFocus={() => editor?.view.dom ?? true}>
        {draft && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              onSave(draft);
            }}
          >
            <PopoverHeader>
              <PopoverTitle>{mode === "template" ? "Fill-in field" : draft.label}</PopoverTitle>
            </PopoverHeader>
            {mode === "template" && (
              <>
                <FormField>
                  <FieldLabel htmlFor="field-key">Filled in with</FieldLabel>
                  <OptionCombobox
                    id="field-key"
                    autoFocus
                    className="w-full"
                    value={draft.key}
                    onValueChange={(value) => {
                      const key = value as FieldKey;
                      setDraft({ ...draft, key, choices: fieldChoices({ key }) });
                    }}
                    options={FIELD_KEYS.map((key) => ({ value: key, label: FIELD_NAMES[key] }))}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="field-label">Label shown until filled in</FieldLabel>
                  <Input id="field-label" value={draft.label} maxLength={200} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="field-choices">Choices, one per line</FieldLabel>
                  <Textarea
                    id="field-choices"
                    rows={3}
                    value={draft.choices.join("\n")}
                    onChange={(event) => setDraft({ ...draft, choices: event.target.value.split("\n").slice(0, 50) })}
                  />
                  <FieldDescription>Leave empty to allow any text.</FieldDescription>
                </FormField>
              </>
            )}
            {mode === "draft" && draft.choices.length > 0 && (
              <FormField>
                <FieldLabel htmlFor="field-value" className="sr-only">
                  {draft.label}
                </FieldLabel>
                <OptionCombobox
                  id="field-value"
                  autoFocus
                  className="w-full"
                  placeholder={`Choose ${draft.label}`}
                  value={draft.value}
                  onValueChange={(value) => setDraft({ ...draft, value })}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.currentTarget.getAttribute("aria-expanded") === "true") return;
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }}
                  options={(draft.choices.includes(edit?.value ?? "") || !edit?.value ? draft.choices : [edit.value, ...draft.choices]).map(
                    (choice) => ({ value: choice, label: choice }),
                  )}
                />
              </FormField>
            )}
            {mode === "draft" && draft.choices.length === 0 && (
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
            <FormActions submit={draft.pos === null ? "Insert field" : "Save field"} onCancel={onClose} />
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ExhibitTitleDialog({
  edit,
  anchor,
  editor,
  onClose,
  onSave,
}: {
  edit: { pos: number; title: string } | null;
  anchor: Anchor;
  editor: Editor | null;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [shown, setShown] = useState(edit);
  if (edit !== shown) {
    setShown(edit);
    setTitle(edit?.title ?? "");
  }
  return (
    <Popover open={edit !== null} onOpenChange={(open) => !open && onClose()} modal="trap-focus">
      <PopoverContent anchor={anchor} align="start" className="w-80" finalFocus={() => editor?.view.dom ?? true}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(title);
          }}
        >
          <PopoverHeader>
            <PopoverTitle>Exhibit title</PopoverTitle>
          </PopoverHeader>
          <FormField>
            <FieldLabel htmlFor="exhibit-title" className="sr-only">
              Exhibit title
            </FieldLabel>
            <Input id="exhibit-title" autoFocus value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
            <FieldDescription>Start with its number, such as &ldquo;P-001: Chat log&rdquo;.</FieldDescription>
          </FormField>
          <FormActions submit="Save title" onCancel={onClose} />
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** The names the Act may be cited by, written into its "may be cited as" line. */
function ShortTitlesDialog({
  names,
  anchor,
  editor,
  onClose,
  onSave,
}: {
  names: string[] | null;
  anchor: Anchor;
  editor: Editor | null;
  onClose: () => void;
  onSave: (names: string[]) => void;
}) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(names);
  if (names !== shown) {
    setShown(names);
    setText(names?.join("\n") ?? "");
  }
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return (
    <Popover open={names !== null} onOpenChange={(open) => !open && onClose()} modal="trap-focus">
      <PopoverContent anchor={anchor} align="start" className="w-80" finalFocus={() => editor?.view.dom ?? true}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (lines.length > 0) onSave(lines);
          }}
        >
          <PopoverHeader>
            <PopoverTitle>Short Titles</PopoverTitle>
          </PopoverHeader>
          <FormField>
            <FieldLabel htmlFor="short-titles" className="sr-only">
              Short Titles
            </FieldLabel>
            <Textarea
              id="short-titles"
              autoFocus
              rows={3}
              value={text}
              placeholder={"Redmont Corporate Entities Act\nRCEA"}
              onChange={(event) => setText(event.target.value)}
            />
            <FieldDescription>
              One per line: the Act&apos;s name first, then any others, such as an abbreviation. They&apos;re written into the
              &ldquo;may be cited as&rdquo; line, and WebCite finds the Act by any of them once it&apos;s posted.
            </FieldDescription>
          </FormField>
          <FormActions submit="Save Short Titles" onCancel={onClose} />
        </form>
      </PopoverContent>
    </Popover>
  );
}

function Preview({ content }: { content: JSONContent }) {
  return (
    <div role="region" aria-label="Forum preview" className="bb-content px-5 py-4">
      <DraftPreview content={content} />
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
  draftId = null,
  filedExhibits = {},
  filerName = "",
}: {
  initialContent: JSONContent;
  content: JSONContent;
  onChange: (content: JSONContent) => void;
  mode: EditorMode;
  kind?: string | null;
  /** The Draft, which pasted images are stored with. Templates have none, so they take no images. */
  draftId?: number | null;
  /** The highest exhibit numbers already filed in the Case, by prefix. */
  filedExhibits?: Record<string, number>;
  /** The Reader's Name for filings, offered as counsel's name. */
  filerName?: string;
}) {
  const [view, setView] = useState<View>("write");
  const [fieldEdit, setFieldEdit] = useState<FieldEdit | null>(null);
  const [isCiting, setIsCiting] = useState(false);
  const [isAmending, setIsAmending] = useState(false);
  const [shortTitles, setShortTitlesEdit] = useState<string[] | null>(null);
  const [amendingAct, setAmendingAct] = useState<{ act: AmendableAct; existing: JSONContent[] } | null>(null);
  const [amendError, setAmendError] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<Anchor>(undefined);
  // Where the citation goes, kept while the picker has focus.
  const citeAt = useRef({ from: 0, to: 0 });
  const [exhibitEdit, setExhibitEdit] = useState<{ pos: number; title: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isAddingParty, setIsAddingParty] = useState(false);
  const [isRepresenting, setIsRepresenting] = useState(false);
  const exhibitOptions: ExhibitOptions = { kind, filed: filedExhibits };
  const takesExhibits = !(kind && isTemplateKind(kind) && isLegislation(kind));

  /** Makes an exhibit of pasted or dropped images, uploading each to the Draft. */
  const addImages = (view: EditorView, files: File[]) => {
    if (draftId === null || files.length === 0) return false;
    setImageError(null);
    const uploads = files.map((file) => ({ file, key: crypto.randomUUID() }));
    const images = uploads.map(({ file, key }) => view.state.schema.nodes.draftImage.create({ uploadKey: key, alt: file.name }));
    view.dispatch(addExhibit(view.state, images, exhibitOptions).tr.scrollIntoView());
    for (const { file, key } of uploads) {
      void fetch(`/drafts/${draftId}/images`, { method: "POST", body: file, headers: { "Content-Type": file.type } })
        .then(async (response) => {
          const result: { imageId?: number; error?: string } = await response.json();
          if (!result.imageId) throw new Error(result.error ?? "Couldn't store that image.");
          finishUpload(view, key, result.imageId);
        })
        .catch((error: unknown) => {
          finishUpload(view, key, null);
          setImageError(error instanceof Error ? error.message : "Couldn't store that image.");
        });
    }
    return true;
  };

  const clickOn: ClickOn = (view, node, nodePos, event) => {
    const edit = (event.target as HTMLElement).closest<HTMLElement>("[data-edit-amendment]");
    if (node.type.name === "amendment" && edit) {
      void openAct(Number(edit.dataset.editAmendment));
      return true;
    }
    if (node.type.name === "exhibit" && (event.target as HTMLElement).closest("[data-exhibit-title]")) {
      setAnchor(anchorAt(view, nodePos + 1));
      setExhibitEdit({ pos: nodePos, title: String(node.attrs.title) });
      return true;
    }
    if (node.type.name !== "field") return false;
    setAnchor(anchorAt(view, nodePos));
    setFieldEdit(fieldEditFor(node, nodePos));
    return true;
  };

  const editor = useEditor({
    extensions: draftExtensions(),
    // Saved Drafts started before list placeholders existed get them too.
    content: mode === "draft" ? listPlaceholders(initialContent) : initialContent,
    immediatelyRender: false,
    // Only "1. " starts something: a numbered list, which is copied as typed numbers.
    enableInputRules: ["orderedList"],
    editorProps: {
      attributes: { class: "draft-editor bb-content", "aria-label": mode === "draft" ? "Draft text" : "Template text" },
      handleClickOn: (view, _clickPos, node, nodePos, event) => clickOn(view, node, nodePos, event),
      handleDOMEvents: { click: (view, event) => tapOn(view, event, clickOn) },
      handlePaste: (view, event) => {
        const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
        return takesExhibits && addImages(view, files);
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = [...(event.dataTransfer?.files ?? [])].filter((file) => file.type.startsWith("image/"));
        if (!takesExhibits || files.length === 0 || draftId === null) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
        return addImages(view, files);
      },
      handleTextInput: (view, from, to, text) => {
        // Typing "[[" opens the citation picker in place of the brackets.
        if (text !== "[" || from < 1 || view.state.doc.textBetween(from - 1, from) !== "[") return false;
        view.dispatch(view.state.tr.delete(from - 1, to));
        citeAt.current = { from: from - 1, to: from - 1 };
        setAnchor(anchorAt(view, from - 1));
        setIsCiting(true);
        return true;
      },
      handleKeyDown: (view, event) => {
        const { selection } = view.state;
        const selectedField = selection instanceof NodeSelection && selection.node.type.name === "field";
        if (event.key === "Enter" && selectedField) {
          setAnchor(anchorAt(view, selection.from));
          setFieldEdit(fieldEditFor(selection.node, selection.from));
          return true;
        }
        if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return false;
        if (selection instanceof TextSelection && indentListItem(view, event.shiftKey)) return true;
        const pos = nextField(view.state, mode, event.shiftKey);
        if (pos === null) return false;
        const node = view.state.doc.nodeAt(pos);
        // A placeholder line is typed in directly.
        if (node?.type.name === "paragraph") {
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)).scrollIntoView());
          return true;
        }
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)).scrollIntoView());
        if (mode === "draft" && node) {
          setAnchor(anchorAt(view, pos));
          setFieldEdit(fieldEditFor(node, pos));
        }
        return true;
      },
    },
    // A Draft's Parties list follows its caption, including one saved before the caption changed.
    onCreate: ({ editor: current }) => {
      const tr = syncParties(current.state);
      if (tr) current.view.dispatch(tr.setMeta("addToHistory", false));
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
  });

  // An Answer's claims each get buttons to affirm or deny them.
  useEffect(() => {
    if (!editor || kind !== "answer") return;
    const plugin = answerButtons();
    editor.registerPlugin(plugin);
    return () => {
      editor.unregisterPlugin(ANSWER_BUTTONS);
    };
  }, [editor, kind]);

  /** Opens an Act's text to amend, with this bill's earlier changes to it. */
  const openAct = async (threadId: number) => {
    setAmendError(null);
    const act = await amendableAct(threadId);
    if (!editor) return;
    if (!act) {
      setAmendError("Only Acts of Congress in force can be amended.");
      return;
    }
    setAmendingAct({ act, existing: amendmentsIn(editor.state.doc, threadId) });
  };

  const openCite = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    citeAt.current = { from, to };
    setAnchor(anchorAt(editor.view, from));
    setIsCiting(true);
  };

  const insertCitation = ({ title, url, pinpoint }: CitationTarget) => {
    setIsCiting(false);
    if (!editor) return;
    const content: JSONContent[] = [{ type: "text", text: title, marks: [{ type: "link", attrs: { href: url } }] }];
    if (pinpoint) content.push({ type: "text", text: `, ${pinpoint}` });
    // Typing after the citation shouldn't extend its link.
    editor.chain().focus().insertContentAt(citeAt.current, content).unsetMark("link").run();
  };

  const newExhibit = () => {
    if (!editor) return;
    const { tr, bodyPos } = addExhibit(editor.state, [], exhibitOptions);
    selectExhibitBody(tr, bodyPos);
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const renameExhibit = (title: string) => {
    const edit = exhibitEdit;
    setExhibitEdit(null);
    if (!editor || !edit || !title.trim()) return;
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        const node = tr.doc.nodeAt(edit.pos);
        if (node?.type.name !== "exhibit") return false;
        tr.setNodeMarkup(edit.pos, undefined, { ...node.attrs, title: title.trim().slice(0, 200) });
        return true;
      })
      .run();
  };

  const saveField = (edit: FieldEdit) => {
    setFieldEdit(null);
    if (!editor) return;
    const label = edit.label.trim() || "text";
    const choices = cleanChoices(edit.choices);
    const isUsual = choices.join("\n") === fieldChoices({ key: edit.key }).join("\n");
    const attrs =
      mode === "draft"
        ? { value: edit.value.trim() }
        : { key: edit.key, label, value: "", options: isUsual ? null : choices };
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
        if (mode === "draft" && node.attrs.key === "text" && attrs.value) {
          tr.replaceWith(pos, pos + node.nodeSize, tr.doc.type.schema.text(attrs.value, node.marks));
          tr.setSelection(TextSelection.create(tr.doc, pos + attrs.value.length));
          return true;
        }
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
        // Other fields for the same thing, such as the plaintiff in the caption and in the text, keep the same value.
        if (mode === "draft" && node.attrs.key !== "text") {
          tr.doc.descendants((other, otherPos) => {
            if (otherPos === pos || other.type.name !== "field") return true;
            if (other.attrs.key === node.attrs.key && other.attrs.value === node.attrs.value) {
              tr.setNodeMarkup(otherPos, undefined, { ...other.attrs, value: attrs.value });
            }
            return true;
          });
        }
        return true;
      })
      .run();
  };

  return (
    <div className="flex flex-col gap-3">
      <Card className="min-h-[60svh] gap-0 overflow-visible py-0">
        <Tabs value={view} onValueChange={(value: View) => setView(value)} className="flex-1 gap-0">
          <TabsList variant="line" aria-label="View" className="h-10! w-full justify-start rounded-t-xl border-b px-2">
            {VIEWS.map(([key, label]) => (
              <TabsTrigger key={key} value={key} className="flex-none px-2.5">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="write" keepMounted className="text-base">
            {editor && (
              <Toolbar
                editor={editor}
                mode={mode}
                kind={kind}
                onInsertField={() => {
                  setAnchor(anchorAt(editor.view, editor.state.selection.from));
                  setFieldEdit({ pos: null, key: "text", label: "", value: "", choices: [] });
                }}
                onCite={openCite}
                onAmend={() => {
                  setAnchor(anchorAt(editor.view, editor.state.selection.from));
                  setIsAmending(true);
                }}
                onShortTitles={() => {
                  const clause = findShortTitleClause(editor.state.doc);
                  setAnchor(anchorAt(editor.view, clause?.from ?? editor.state.selection.from));
                  setShortTitlesEdit(clause?.names ?? []);
                }}
                onAddExhibit={takesExhibits ? newExhibit : null}
                onRenameExhibit={(pos) => {
                  const node = editor.state.doc.nodeAt(pos);
                  if (node?.type.name !== "exhibit") return;
                  setAnchor(anchorAt(editor.view, pos + 1));
                  setExhibitEdit({ pos, title: String(node.attrs.title) });
                }}
                onRenumberExhibits={() => {
                  const tr = renumberExhibits(editor.state, filedExhibits);
                  editor.view.focus();
                  if (!tr) return void toast("Exhibits are already in order.");
                  editor.view.dispatch(tr);
                  const renumbered = editor.state.doc;
                  toast.success("Renumbered exhibits", {
                    duration: 6_000,
                    action: {
                      label: "Undo",
                      onClick: () => {
                        // Only while nothing else has changed, so Undo can't take back other edits.
                        if (editor.state.doc.eq(renumbered)) editor.chain().focus().undo().run();
                        else toast("The draft has changed since. Use Undo in the toolbar instead.");
                      },
                    },
                  });
                }}
                onRepresent={takesExhibits && mode === "draft" ? () => {
                  setAnchor(anchorAt(editor.view, editor.state.selection.from));
                  setIsRepresenting(true);
                } : null}
                onAddParty={() => {
                  setAnchor(anchorAt(editor.view, editor.state.selection.from));
                  setIsAddingParty(true);
                }}
              />
            )}
            {[
              { message: amendError, dismiss: () => setAmendError(null) },
              { message: imageError, dismiss: () => setImageError(null) },
            ].map(
              ({ message, dismiss }) =>
                message && (
                  <Alert key={message} variant="destructive" className="rounded-none border-x-0 border-t-0">
                    <CircleAlert />
                    <AlertDescription>{message}</AlertDescription>
                    <AlertAction>
                      <Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={dismiss}>
                        <X />
                      </Button>
                    </AlertAction>
                  </Alert>
                ),
            )}
            <EditorContent editor={editor} />
            {editor && <ExhibitHover editor={editor} />}
          </TabsContent>
          <TabsContent value="preview" className="text-base">
            {view === "preview" && <Preview content={content} />}
          </TabsContent>
          <TabsContent value="bbcode">
            {view === "bbcode" && <pre className="px-5 py-4 text-sm break-all whitespace-pre-wrap">{toBbCode(content)}</pre>}
          </TabsContent>
        </Tabs>
      </Card>
      <CitationPicker
        open={isCiting}
        anchor={anchor}
        finalFocus={() => editor?.view.dom ?? true}
        onClose={() => setIsCiting(false)}
        onInsert={insertCitation}
      />
      <AmendPicker
        open={isAmending}
        anchor={anchor}
        finalFocus={() => editor?.view.dom ?? true}
        onClose={() => setIsAmending(false)}
        onChoose={(threadId) => {
          setIsAmending(false);
          void openAct(threadId);
        }}
      />
      <AmendDialog
        act={amendingAct?.act ?? null}
        existing={amendingAct?.existing ?? []}
        onClose={() => setAmendingAct(null)}
        onApply={(edited) => {
          const act = amendingAct?.act;
          setAmendingAct(null);
          if (!editor || !act) return;
          editor.view.dispatch(updateBill(editor.state, act, edited).scrollIntoView());
        }}
      />
      <RepresentationDialog
        open={isRepresenting}
        anchor={anchor}
        editor={editor}
        filerName={filerName}
        onClose={() => setIsRepresenting(false)}
        onSave={(counsel) => {
          setIsRepresenting(false);
          if (!editor) return;
          const tr = (counsel && setCounsel(editor.state, counsel)) || editor.state.tr;
          selectExhibitBody(tr, addRepresentation(editor.state, tr));
          editor.view.dispatch(tr);
          editor.view.focus();
        }}
      />
      <AddPartyDialog
        open={isAddingParty}
        anchor={anchor}
        editor={editor}
        onClose={() => setIsAddingParty(false)}
        onAdd={(name, role) => {
          setIsAddingParty(false);
          const tr = editor && addParty(editor.state, name, role);
          if (tr) editor.view.dispatch(tr.scrollIntoView());
        }}
      />
      <ShortTitlesDialog
        names={shortTitles}
        anchor={anchor}
        editor={editor}
        onClose={() => setShortTitlesEdit(null)}
        onSave={(names) => {
          setShortTitlesEdit(null);
          if (!editor) return;
          editor.view.dispatch(setShortTitles(editor.state, names, kind).scrollIntoView());
          editor.view.focus();
        }}
      />
      <ExhibitTitleDialog
        edit={exhibitEdit}
        anchor={anchor}
        editor={editor}
        onClose={() => setExhibitEdit(null)}
        onSave={renameExhibit}
      />
      <FieldDialog edit={fieldEdit} mode={mode} editor={editor} anchor={anchor} onClose={() => setFieldEdit(null)} onSave={saveField} />
    </div>
  );
}

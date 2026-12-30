"use client";

import type { Editor, JSONContent } from "@tiptap/core";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import type { Node as PmNode } from "@tiptap/pm/model";
import { liftListItem, sinkListItem } from "@tiptap/pm/schema-list";
import { type EditorState, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type * as Y from "yjs";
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
  Gavel,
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
import { Checkbox } from "@/components/ui/checkbox";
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
import { type AmendableAct, amendableAct, legalCode } from "@/drafting/cite-actions";
import {
  addClaim,
  claimLine,
  type CodeField,
  hasClaimList,
  isCodeField,
  type LegalCode,
  takesWrong,
  type Wrong,
  writeClaim,
} from "@/drafting/codes";
import { toBbCode } from "@/drafting/bbcode";
import type { PresenceUser } from "@/drafting/presence";
import { DEFAULT_LABELS, draftExtensions, FIELD_KEYS, type FieldKey, fieldChoices } from "@/drafting/extensions";
import {
  type EditorMode,
  FieldEditing,
  type FieldRun,
  fieldAtSelection,
  fillField,
  nextField,
  selectField,
} from "@/drafting/field-editing";
import { addParty, captionParties, type Counsel, hasPartiesList, setCounsel, syncParties } from "@/drafting/parties";
import { isLegislation, isTemplateKind } from "@/drafting/kinds";
import { draftTown } from "@/drafting/legislation";
import { TOWNS } from "@/content/towns";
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
  charge: "Charge (a crime from the Criminal Code Act)",
  claim: "Claim (a violation from the Redmont Civil Code Act)",
  sentence: "Sentence (the penalty of each crime charged)",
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
        hasChargeList: mode === "draft" && hasClaimList(current.state, "charge"),
        hasClaimList: mode === "draft" && hasClaimList(current.state, "claim"),
        inAmendment: current.isActive("amendment"),
        reworded: current.isActive("change", { kind: "reworded" }),
        hasSelection: !current.state.selection.empty,
        inField: mode === "template" && fieldAtSelection(current.state) !== null,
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
  const addAnother = (key: CodeField) => () => {
    const tr = addClaim(editor.state, key);
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };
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
    ...(state.hasChargeList ? [{ label: "Add a charge", icon: Gavel, onClick: addAnother("charge") }] : []),
    ...(state.hasClaimList ? [{ label: "Add a claim", icon: Scale, onClick: addAnother("claim") }] : []),
    ...(isLaw ? [{ label: "Amend an Act", icon: FilePen, onClick: onAmend }] : []),
    ...(isLaw && mode === "draft" ? [{ label: "Short Titles", icon: Tags, onClick: onShortTitles }] : []),
    ...(mode === "template"
      ? [{ label: state.inField ? "Change this fill-in field" : "Fill-in field", icon: Braces, onClick: onInsertField }]
      : []),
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
      <ToolButton label="Insert a section sign" shortcut={["Mod", "Shift", "6"]} onClick={() => chain().insertContent("§").run()}><span aria-hidden>§</span></ToolButton>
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

function isSectionShortcut(event: KeyboardEvent): boolean {
  return (event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && event.code === "Digit6";
}

/** Typing a space after "ss." on its own turns it into "§ ". */
function sectionSignAt(view: EditorView, from: number, to: number, text: string): boolean {
  if (text !== " ") return false;
  const $from = view.state.doc.resolve(from);
  const offset = $from.parentOffset;
  const before = $from.parent.textBetween(Math.max(0, offset - 4), offset, undefined, "\ufffc");
  if (!/(^|\s)ss\.$/.test(before)) return false;
  view.dispatch(view.state.tr.insertText("§ ", from - 3, to));
  return true;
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

/** A field being inserted into a template, or one already there, by where it is. */
type FieldEdit = { at: { from: number; to: number }; isNew: boolean; key: FieldKey; label: string; choices: string[]; caps: boolean };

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

/** Sets what a template's Fill-in field is filled in with, the label it shows until then, and any choices. */
function FieldDialog({
  edit,
  editor,
  anchor,
  onClose,
  onSave,
  onRemove,
}: {
  edit: FieldEdit | null;
  editor: Editor | null;
  anchor: Anchor;
  onClose: () => void;
  onSave: (edit: FieldEdit) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<FieldEdit | null>(edit);
  const [shown, setShown] = useState(edit);
  if (edit !== shown) {
    setShown(edit);
    setDraft(edit);
  }
  return (
    <Popover open={edit !== null} onOpenChange={(open) => !open && onClose()} modal="trap-focus">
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
              <PopoverTitle>Fill-in field</PopoverTitle>
            </PopoverHeader>
            <FormField>
              <FieldLabel htmlFor="field-key">Filled in with</FieldLabel>
              <OptionCombobox
                id="field-key"
                autoFocus
                className="w-full"
                value={draft.key}
                onValueChange={(value) => {
                  const key = value as FieldKey;
                  const label = !draft.label || draft.label === DEFAULT_LABELS[draft.key] ? DEFAULT_LABELS[key] : draft.label;
                  setDraft({ ...draft, key, label, choices: fieldChoices({ key }) });
                }}
                options={FIELD_KEYS.map((key) => ({ value: key, label: FIELD_NAMES[key] }))}
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="field-label">Label shown until filled in</FieldLabel>
              <Input
                id="field-label"
                value={draft.label}
                maxLength={200}
                placeholder={DEFAULT_LABELS[draft.key]}
                onChange={(event) => setDraft({ ...draft, label: event.target.value })}
              />
            </FormField>
            {isCodeField(draft.key) ? (
              <FieldDescription>
                Lists the {draft.key === "charge" ? "crimes in the Criminal Code Act" : "violations in the Redmont Civil Code Act"} to choose from.
                Anything else can still be typed.
              </FieldDescription>
            ) : (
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
            )}
            <FormField orientation="horizontal">
              <Checkbox id="field-caps" checked={draft.caps} onCheckedChange={(caps) => setDraft({ ...draft, caps })} />
              <FieldLabel htmlFor="field-caps" className="font-normal">
                Always in capitals
              </FieldLabel>
            </FormField>
            <div className="flex items-center justify-between gap-2">
              {draft.isNew ? (
                <span />
              ) : (
                <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
                  Remove field
                </Button>
              )}
              <FormActions submit={draft.isNew ? "Insert field" : "Save field"} onCancel={onClose} />
            </div>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}

const CHOICES = new PluginKey("fieldChoices");

/** Something a field can be filled in with. A crime or violation is written out as a whole claim. */
type Choice = { text: string; detail?: string; wrong?: Wrong };

const sameChoices = (a: Choice[], b: Choice[]) => a.length === b.length && a.every((choice, index) => choice.text === b[index].text);

/**
 * The choices for the field at the cursor in a Draft, such as the court,
 * listed below it. Arrow keys move through them, Enter picks one and Escape
 * hides them; typing filters them, or writes something else. A charge lists
 * the Criminal Code Act's crimes and a claim the Redmont Civil Code Act's
 * violations, read from the Act the first time one is needed, and so does
 * each new line in their list. None of those is picked until it is typed or
 * arrowed to, so Enter on an empty line still leaves the list.
 */
function FieldChoices({ editor }: { editor: Editor }) {
  const [shown, setShown] = useState<{ run: FieldRun; choices: Choice[]; active: number } | null>(null);
  const setActive = (active: number) => setShown((current) => current && { ...current, active });
  const dismissed = useRef<number | null>(null);
  const keys = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const codes = useRef<Partial<Record<CodeField, LegalCode | null>>>({});

  useEffect(() => {
    const requested = new Set<CodeField>();
    const wrongs = (key: CodeField): Choice[] => {
      if (!codes.current[key] && !requested.has(key)) {
        requested.add(key);
        void legalCode(key).then(
          (result) => {
            codes.current[key] = result;
            if (!editor.isDestroyed) update();
          },
          () => undefined,
        );
      }
      return (codes.current[key]?.wrongs ?? []).map((wrong) => ({
        text: wrong.name,
        detail: `${wrong.label} · ${wrong.type} · ${wrong.penalty}`,
        wrong,
      }));
    };
    const choicesFor = (run: FieldRun): Choice[] => {
      const { key } = run.mark.attrs;
      if (!isCodeField(key)) return fieldChoices(run.mark.attrs).map((text) => ({ text }));
      return takesWrong(editor.state, run) ? wrongs(key) : [];
    };
    const update = () => {
      const run = fieldAtSelection(editor.state) ?? claimLine(editor.state);
      if (!run || dismissed.current !== run.from) dismissed.current = null;
      const all = run ? choicesFor(run) : [];
      const typed = run && !run.mark.attrs.empty && !all.some((choice) => choice.text === run.text) ? run.text.toLowerCase() : "";
      const choices = all.filter((choice) => choice.text.toLowerCase().includes(typed));
      // A field already set to one of its choices lists them again only when selected whole.
      const { from, to } = editor.state.selection;
      const isSet = run && !run.mark.attrs.empty && !typed && (from !== run.from || to !== run.to);
      if (!run || isSet || choices.length === 0 || dismissed.current !== null || !editor.isFocused) return setShown(null);
      setShown((current) => {
        const same = current?.run.from === run.from && sameChoices(current.choices, choices);
        const written = choices.findIndex((choice) => choice.text.toLowerCase() === run.text.toLowerCase());
        const first = isCodeField(run.mark.attrs.key) && !typed ? -1 : 0;
        return { run, choices, active: same ? current.active : written === -1 ? first : written };
      });
    };
    const blur = () => setShown(null);
    editor.on("transaction", update);
    editor.on("focus", update);
    editor.on("blur", blur);
    const plugin = new Plugin({ key: CHOICES, props: { handleKeyDown: (_view, event) => keys.current(event) } });
    // Before the editor's own keys, so Enter picks a choice instead of starting a new line.
    editor.registerPlugin(plugin, (added, plugins) => [added, ...plugins]);
    return () => {
      editor.off("transaction", update);
      editor.off("focus", update);
      editor.off("blur", blur);
      editor.unregisterPlugin(CHOICES);
    };
  }, [editor]);

  const pick = (choice: Choice) => {
    if (!shown) return;
    const { state } = editor;
    const { key } = shown.run.mark.attrs;
    const code = isCodeField(key) ? codes.current[key] : null;
    const claim = choice.wrong && code ? writeClaim(state, shown.run, choice.wrong, code) : null;
    editor.view.dispatch(claim ?? fillField(state, shown.run, choice.text));
    editor.view.focus();
  };

  useEffect(() => {
    keys.current = (event) => {
      if (!shown || event.altKey || event.ctrlKey || event.metaKey) return false;
      const { choices, active } = shown;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const from = event.key === "ArrowDown" ? active + 1 : (active < 0 ? choices.length : active) - 1;
        setActive((from + choices.length) % choices.length);
        return true;
      }
      if (event.key === "Enter") {
        if (!choices[active]) return false;
        pick(choices[active]);
        return true;
      }
      if (event.key === "Escape") {
        dismissed.current = shown.run.from;
        setShown(null);
        return true;
      }
      return false;
    };
  });

  return (
    <Popover open={shown !== null} modal={false}>
      {shown && (
        <PopoverContent
          anchor={anchorAt(editor.view, shown.run.from)}
          align="start"
          className="max-h-72 w-auto max-w-96 min-w-40 gap-0 overflow-y-auto p-1"
          initialFocus={false}
          finalFocus={false}
        >
          <div role="listbox" aria-label={`Choices for ${String(shown.run.mark.attrs.label)}`}>
            {shown.choices.map((choice, index) => (
              <button
                key={choice.wrong?.label ?? choice.text}
                // Keeps the choice the arrow keys are on in view.
                ref={(element) => {
                  if (index === shown.active) element?.scrollIntoView({ block: "nearest" });
                }}
                type="button"
                role="option"
                aria-selected={index === shown.active}
                tabIndex={-1}
                className="flex w-full flex-col rounded-md px-2 py-1 text-left text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
                // Keeps the cursor in the editor.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(choice)}
              >
                {choice.text}
                {choice.detail && <span className="max-w-full truncate text-xs text-muted-foreground">{choice.detail}</span>}
              </button>
            ))}
          </div>
        </PopoverContent>
      )}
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
 * views. In a Draft, Tab selects the next Fill-in field to type over; in a
 * template, fields can be inserted and changed.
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
  collaboration = null,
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
  /**
   * The shared document a Draft is edited in, already loaded, with its
   * connection and who is editing, for cursors. The text comes from it, not from initialContent.
   */
  collaboration?: { doc: Y.Doc; provider: HocuspocusProvider; user: PresenceUser } | null;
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
  // A bill for a Town is numbered in its format and amends its documents.
  const town = draftTown(initialContent);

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
    return false;
  };

  const editor = useEditor({
    extensions: [
      ...draftExtensions({ collaborative: collaboration !== null }),
      ...(collaboration
        ? [
            Collaboration.configure({ document: collaboration.doc }),
            CollaborationCaret.configure({ provider: collaboration.provider, user: collaboration.user }),
          ]
        : []),
      FieldEditing.configure({ mode }),
    ],
    content: collaboration ? undefined : initialContent,
    immediatelyRender: false,
    // Only "1. " starts something: a numbered list, which is copied as typed numbers.
    enableInputRules: ["orderedList"],
    editorProps: {
      attributes: {
        class: "draft-editor bb-content",
        "aria-label": mode === "draft" ? "Draft text" : "Template text",
        ...(town && { "data-town": town }),
      },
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
        if (sectionSignAt(view, from, to, text)) return true;
        // Typing "[[" opens the citation picker in place of the brackets.
        if (text !== "[" || from < 1 || view.state.doc.textBetween(from - 1, from) !== "[") return false;
        view.dispatch(view.state.tr.delete(from - 1, to));
        citeAt.current = { from: from - 1, to: from - 1 };
        setAnchor(anchorAt(view, from - 1));
        setIsCiting(true);
        return true;
      },
      handleKeyDown: (view, event) => {
        if (isSectionShortcut(event)) {
          view.dispatch(view.state.tr.insertText("§"));
          return true;
        }
        if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return false;
        if (view.state.selection.empty && indentListItem(view, event.shiftKey)) return true;
        const run = nextField(view.state, mode, event.shiftKey);
        if (!run) return false;
        view.dispatch(selectField(view.state, run));
        return true;
      },
    },
    // A Draft's Parties list follows its caption, including one saved before the caption changed.
    // A shared Draft's text isn't loaded yet here, and its list is kept in step as it's edited.
    onCreate: ({ editor: current }) => {
      if (collaboration) return;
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
    const act = await amendableAct(threadId, town);
    if (!editor) return;
    if (!act) {
      setAmendError(town ? `Only ${TOWNS[town].name}'s own documents can be amended.` : "Only Acts of Congress in force can be amended.");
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

  /** Inserts or changes a template's field, showing its label until a Draft fills it in. */
  const saveField = (edit: FieldEdit) => {
    setFieldEdit(null);
    if (!editor) return;
    const label = edit.label.trim().slice(0, 200) || DEFAULT_LABELS[edit.key];
    const choices = cleanChoices(edit.choices);
    const isUsual = choices.join("\n") === fieldChoices({ key: edit.key }).join("\n");
    const { from, to } = edit.at;
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        const { schema } = tr.doc.type;
        const own = from === to ? tr.doc.resolve(from).marks() : (tr.doc.nodeAt(from)?.marks ?? []);
        const old = own.find((mark) => mark.type.name === "field");
        const field = schema.marks.field.create({ ...old?.attrs, key: edit.key, label, empty: true, options: isUsual ? null : choices, caps: edit.caps });
        const marks = field.addToSet(own.filter((mark) => mark.type.name !== "field"));
        tr.replaceWith(from, to, schema.text(label, marks));
        tr.setSelection(TextSelection.create(tr.doc, from, from + label.length));
        return true;
      })
      .run();
  };

  const removeField = () => {
    const edit = fieldEdit;
    setFieldEdit(null);
    if (!editor || !edit) return;
    editor.chain().focus().command(({ tr }) => Boolean(tr.removeMark(edit.at.from, edit.at.to, tr.doc.type.schema.marks.field))).run();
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
                  const { state } = editor;
                  const { from, to } = state.selection;
                  const run = fieldAtSelection(state);
                  setAnchor(anchorAt(editor.view, run?.from ?? from));
                  setFieldEdit(
                    run
                      ? {
                          at: { from: run.from, to: run.to },
                          isNew: false,
                          key: run.mark.attrs.key,
                          label: String(run.mark.attrs.label),
                          choices: fieldChoices(run.mark.attrs),
                          caps: Boolean(run.mark.attrs.caps),
                        }
                      : { at: { from, to }, isNew: true, key: "text", label: state.doc.textBetween(from, to, " ").trim(), choices: [], caps: false },
                  );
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
            {editor && mode === "draft" && <FieldChoices editor={editor} />}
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
        town={town}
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
      <FieldDialog
        edit={fieldEdit}
        editor={editor}
        anchor={anchor}
        onClose={() => setFieldEdit(null)}
        onSave={saveField}
        onRemove={removeField}
      />
    </div>
  );
}

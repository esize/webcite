"use client";

import type { JSONContent } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { ChevronDown, Redo, Undo } from "lucide-react";
import { useMemo, useRef } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type AddableSection, actDocument, addableSections, addSection } from "@/drafting/amendments";
import type { AmendableAct } from "@/drafting/cite-actions";
import { draftExtensions } from "@/drafting/extensions";

/** How many pieces of the Act have changes: restated text with a change, or an added Section. */
function changedCount(doc: PmNode): number {
  let count = 0;
  doc.forEach((node) => {
    if (node.type.name !== "amendment") return;
    let changed = Boolean(node.attrs.adds);
    node.descendants((child) => {
      if (child.marks.some((mark) => mark.type.name === "change")) changed = true;
      return !changed;
    });
    if (changed) count++;
  });
  return count;
}

function ActEditor({ act, existing, onApply, onCancel }: { act: AmendableAct; existing: JSONContent[]; onApply: (edited: PmNode) => void; onCancel: () => void }) {
  const content = useMemo(() => actDocument(act, act.sections, existing), [act, existing]);
  const additions = useMemo(() => addableSections(act.sections), [act.sections]);
  // Run once the menu has closed, so the new Section's cursor keeps focus.
  const adding = useRef<AddableSection | null>(null);
  const editor = useEditor({
    extensions: draftExtensions(),
    content,
    immediatelyRender: false,
    enableInputRules: false,
    editorProps: { attributes: { class: "draft-editor draft-act-editor bb-content", "aria-label": `Text of the ${act.title}` } },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? { changed: changedCount(current.state.doc), reworded: current.isActive("change", { kind: "reworded" }), hasSelection: !current.state.selection.empty }
        : { changed: 0, reworded: false, hasSelection: false },
  });
  if (!editor || !state) return null;
  const chain = () => editor.chain().focus();

  return (
    <>
      <div role="toolbar" aria-label="Changes" className="flex flex-wrap items-center gap-1 border-b px-4 py-2">
        <Button
          variant={state.reworded ? "secondary" : "outline"}
          size="sm"
          disabled={!state.hasSelection}
          title="Mark the selected words as reworded (yellow)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => chain().setMark("change", { kind: "reworded" }).run()}
        >
          Mark reworded
        </Button>
        {additions.length > 0 && (
          <DropdownMenu
            onOpenChangeComplete={(open) => {
              if (open || !adding.current) return;
              editor.view.dispatch(addSection(editor.state, act, adding.current).scrollIntoView());
              adding.current = null;
              editor.view.focus();
            }}
          >
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              Add a Section
              <ChevronDown data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent finalFocus={() => editor.view.dom} className="w-64">
              <DropdownMenuGroup>
                {additions.map((addition) => (
                  <DropdownMenuItem key={addition.part ?? ""} onClick={() => (adding.current = addition)}>
                    {addition.part ? `To ${addition.part}, after Section ${addition.after}` : `After Section ${addition.after}`}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <span className="ml-auto flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Undo" title="Undo" onMouseDown={(event) => event.preventDefault()} onClick={() => chain().undo().run()}>
            <Undo />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Redo" title="Redo" onMouseDown={(event) => event.preventDefault()} onClick={() => chain().redo().run()}>
            <Redo />
          </Button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        <EditorContent editor={editor} />
      </div>
      <DialogFooter className="mx-0 mb-0 items-center sm:justify-between">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {state.changed === 0 ? "No changes yet." : state.changed === 1 ? "1 Section changed." : `${state.changed} Sections changed.`}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => onApply(editor.state.doc)}>Update bill</Button>
        </div>
      </DialogFooter>
    </>
  );
}

/**
 * The whole text of an Act to amend. Typing adds words in green, deleting
 * strikes them through in red, and "Mark reworded" turns a selection yellow.
 * "Update bill" restates every changed Section in the bill.
 */
export function AmendDialog({
  act,
  existing,
  onApply,
  onClose,
}: {
  act: AmendableAct | null;
  existing: JSONContent[];
  onApply: (edited: PmNode) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={act !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[min(90svh,60rem)] w-[min(64rem,calc(100vw-2rem))] max-w-none flex-col gap-0 p-0 sm:max-w-none">
        {act && (
          <>
            <DialogHeader className="border-b p-4 pr-12">
              <DialogTitle>Amend the {act.title}</DialogTitle>
              <DialogDescription>
                Edit the Act&apos;s text as it should read. Words you type are added in green, words you delete are struck through in
                red, and &quot;Mark reworded&quot; turns selected words yellow. Each Section you change is restated in the bill.
              </DialogDescription>
              {act.later.length > 0 && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Posted since this text last changed, so it may not include: {act.later.map((item) => item.title).join(", ")}.
                  </AlertDescription>
                </Alert>
              )}
            </DialogHeader>
            {act.sections.length === 0 ? (
              <p className="flex-1 p-4 text-sm text-muted-foreground">Webcite couldn&apos;t find numbered Parts or Sections in this Act.</p>
            ) : (
              <ActEditor key={act.threadId} act={act} existing={existing} onApply={onApply} onCancel={onClose} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

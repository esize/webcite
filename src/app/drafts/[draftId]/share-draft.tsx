"use client";

import { Copy, Crown, Ellipsis, Link2, UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { loadEditors, removeEditor, setEditable, setShared, transferOwnership } from "@/drafting/actions";
import type { Person } from "@/drafting/editors";
import { PersonAvatar } from "./presence";

const subscribe = () => () => {};

/** The site's address, which only the browser knows; the server renders the link without it. */
const useOrigin = () =>
  useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "",
  );

function CopyableLink({ url, label }: { url: string; label: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it instead.");
    }
  };
  return (
    <InputGroup>
      <InputGroupInput aria-label={label} readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label={`Copy ${label.toLowerCase()}`} onClick={copy}>
          <Copy />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A link setting that a switch turns on and off. Turning it on again makes a new link. */
function LinkSetting(props: {
  id: string;
  label: string;
  linkLabel: string;
  token: string | null;
  path: string;
  hint: string;
  onToggle: (isOn: boolean) => Promise<string | null>;
  failure: string;
}) {
  const [token, setToken] = useState(props.token);
  const [isPending, startTransition] = useTransition();
  const origin = useOrigin();
  const toggle = (isOn: boolean) =>
    startTransition(async () => {
      try {
        setToken(await props.onToggle(isOn));
      } catch {
        toast.error(props.failure);
      }
    });
  return (
    <>
      <Field orientation="horizontal">
        <Switch id={props.id} checked={token !== null} disabled={isPending} onCheckedChange={toggle} />
        <FieldLabel htmlFor={props.id} className="font-normal">
          {props.label}
        </FieldLabel>
      </Field>
      {token && (
        <Field>
          <CopyableLink url={`${origin}${props.path}${token}`} label={props.linkLabel} />
          <FieldDescription className="text-xs">{props.hint}</FieldDescription>
        </Field>
      )}
    </>
  );
}

function EditorList({ draftId, editors, onChange }: { draftId: number; editors: Person[]; onChange: () => void }) {
  const router = useRouter();
  const [handingTo, setHandingTo] = useState<Person | null>(null);
  const [isPending, startTransition] = useTransition();
  if (editors.length === 0) return <p className="text-xs text-muted-foreground">Nobody has joined yet.</p>;

  const remove = (editor: Person) =>
    startTransition(async () => {
      await removeEditor(draftId, editor.id);
      toast.success(`${editor.name} can no longer edit this draft.`);
      onChange();
    });
  const handOver = (editor: Person) =>
    startTransition(async () => {
      await transferOwnership(draftId, editor.id);
      toast.success(`${editor.name} now owns this draft.`);
      router.refresh();
    });

  return (
    <>
      <ul aria-label="Editors" className="flex flex-col gap-2">
        {editors.map((editor) => (
          <li key={editor.id} className="flex items-center gap-2 text-sm">
            <PersonAvatar person={editor} />
            <span className="min-w-0 flex-1 truncate">{editor.name}</span>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button size="icon-xs" variant="ghost" aria-label={`Change ${editor.name}'s access`} disabled={isPending} />}
              >
                <Ellipsis />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => setHandingTo(editor)}>
                  <Crown />
                  Make owner
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => remove(editor)}>
                  <UserMinus />
                  Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      <AlertDialog open={handingTo !== null} onOpenChange={(open) => !open && setHandingTo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make {handingTo?.name} the owner?</AlertDialogTitle>
            <AlertDialogDescription>
              They&apos;ll own this draft and its images, and decide who can edit it. You&apos;ll stay on as an editor.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (handingTo) handOver(handingTo);
                setHandingTo(null);
              }}
            >
              Make owner
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type Props = { draftId: number; shareToken: string | null; editToken: string | null };

/** The owner's sharing: a read-only link for anyone, and an edit link for Readers to join as editors. */
export function ShareDraft({ draftId, shareToken, editToken }: Props) {
  const [editors, setEditors] = useState<Person[] | null>(null);
  const refresh = () => {
    void loadEditors(draftId).then(setEditors);
  };
  return (
    <Popover onOpenChange={(open) => open && refresh()}>
      <PopoverTrigger render={<Button size="sm" variant="outline" />}>
        <Link2 data-icon="inline-start" />
        Share
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))]">
        <PopoverHeader>
          <PopoverTitle>Share this draft</PopoverTitle>
          <PopoverDescription className="text-xs">
            Anyone with the read link can read it as the forum would show it, without logging in. Readers who open the edit
            link can join to edit it with you.
          </PopoverDescription>
        </PopoverHeader>
        <LinkSetting
          id="share-draft"
          label="Share by link"
          linkLabel="Link"
          token={shareToken}
          path="/shared/"
          hint="Turning sharing off stops this link working. Sharing again makes a new link."
          onToggle={(isOn) => setShared(draftId, isOn)}
          failure="Couldn't change sharing for this draft."
        />
        <Separator />
        <LinkSetting
          id="edit-draft"
          label="Invite editors by link"
          linkLabel="Edit link"
          token={editToken}
          path="/drafts/join/"
          hint="Only signed-in Readers can join. Turning this off stops new joins; editors who joined keep editing until you remove them."
          onToggle={(isOn) => setEditable(draftId, isOn)}
          failure="Couldn't change the edit link."
        />
        {editors && <EditorList draftId={draftId} editors={editors} onChange={refresh} />}
      </PopoverContent>
    </Popover>
  );
}

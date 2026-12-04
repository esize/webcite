"use client";

import { Copy, Link2 } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import posthog from "posthog-js";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { setShared } from "@/drafting/actions";

const subscribe = () => () => {};

/** The site's address, which only the browser knows; the server renders the link without it. */
const useOrigin = () =>
  useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "",
  );

/** Shares the Draft by a link anyone can open without logging in, or stops sharing it. */
export function ShareDraft({ draftId, initialToken }: { draftId: number; initialToken: string | null }) {
  const [token, setToken] = useState(initialToken);
  const [isPending, startTransition] = useTransition();
  const origin = useOrigin();
  const url = token ? `${origin}/shared/${token}` : "";

  const toggle = (isShared: boolean) =>
    startTransition(async () => {
      try {
        setToken(await setShared(draftId, isShared));
        posthog.capture("draft_sharing_changed", { is_shared: isShared });
      } catch {
        toast.error(isShared ? "Couldn't share this draft." : "Couldn't stop sharing this draft.");
      }
    });

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      posthog.capture("draft_share_link_copied");
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it instead.");
    }
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" />}>
        <Link2 data-icon="inline-start" />
        {token ? "Shared" : "Share"}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))]">
        <PopoverHeader>
          <PopoverTitle>Share this draft</PopoverTitle>
          <PopoverDescription className="text-xs">
            Anyone with the link can read it as the forum would show it, without logging in. They see your latest saved
            changes, but can&apos;t edit.
          </PopoverDescription>
        </PopoverHeader>
        <Field orientation="horizontal">
          <Switch id="share-draft" checked={token !== null} disabled={isPending} onCheckedChange={toggle} />
          <FieldLabel htmlFor="share-draft" className="font-normal">
            Share by link
          </FieldLabel>
        </Field>
        {token && (
          <Field>
            <InputGroup>
              <InputGroupInput aria-label="Link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Copy link" onClick={copy}>
                  <Copy />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription className="text-xs">Turning sharing off stops this link working. Sharing again makes a new link.</FieldDescription>
          </Field>
        )}
      </PopoverContent>
    </Popover>
  );
}

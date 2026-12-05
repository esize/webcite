"use client";

import { CircleAlert, History, ShieldCheck, Undo2 } from "lucide-react";
import { undoCorrection } from "@/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useEditMode } from "./edit-mode";
import { useAdminAction } from "./use-action";

export type HistoryItem = {
  correctionId: number;
  summary: string;
  by: string;
  at: string;
  isReverted: boolean;
  isStale: boolean;
};

/** Something on this page an admin should look at, and where it is. */
export type CheckItem = { label: string; href?: string };

const BAR = "mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-sm";

/** Above the document: turns editing on, lists what to check, and keeps the change history. */
export function AdminBar({ threadId, checks, history }: { threadId?: number; checks: CheckItem[]; history?: HistoryItem[] }) {
  const { isEditing, setEditing } = useEditMode();
  return (
    <div className={BAR} role="region" aria-label="Admin">
      <span className="flex items-center gap-1.5 font-medium">
        <ShieldCheck className="size-4 text-muted-foreground" aria-hidden />
        Admin
      </span>
      <Label className="gap-2 font-normal">
        <Switch aria-label="Edit" checked={isEditing} onCheckedChange={setEditing} />
        Edit
      </Label>
      <div className="ml-auto flex items-center gap-1">
        <ChecksMenu checks={checks} onOpen={() => setEditing(true)} />
        {threadId && history && <HistoryMenu threadId={threadId} history={history} />}
      </div>
    </div>
  );
}

/** For an admin who can't make changes yet. */
export function AdminBarLocked() {
  return (
    <div className={BAR} role="region" aria-label="Admin">
      <span className="flex items-center gap-1.5 font-medium">
        <ShieldCheck className="size-4 text-muted-foreground" aria-hidden />
        Admin
      </span>
      <span className="text-muted-foreground">Turn on two-factor login in Discord, then sign in again, to make admin changes.</span>
    </div>
  );
}

function ChecksMenu({ checks, onOpen }: { checks: CheckItem[]; onOpen: () => void }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <CircleAlert data-icon="inline-start" className={checks.length ? "text-attention" : undefined} />
        To check
        <Badge variant="secondary" className="tabular-nums">
          {checks.length}
        </Badge>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>To check</PopoverTitle>
          <PopoverDescription className="text-xs">Things WebCite guessed, or that changed since an admin looked.</PopoverDescription>
        </PopoverHeader>
        {checks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to check on this page.</p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {checks.map((check) => (
              <li key={check.label}>
                {check.href ? (
                  <a href={check.href} onClick={onOpen} className="block rounded-md px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:bg-muted">
                    {check.label}
                  </a>
                ) : (
                  <p className="px-2 py-1.5 text-sm">{check.label}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function HistoryMenu({ threadId, history }: { threadId: number; history: HistoryItem[] }) {
  const { run, isPending, error } = useAdminAction();
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <History data-icon="inline-start" />
        History
        <Badge variant="secondary" className="tabular-nums">
          {history.length}
        </Badge>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))]">
        <PopoverHeader>
          <PopoverTitle>Change history</PopoverTitle>
          <PopoverDescription className="text-xs">Every admin change to this page. Undo puts back what was there before.</PopoverDescription>
        </PopoverHeader>
        {error && <FieldError>{error}</FieldError>}
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No changes yet.</p>
        ) : (
          <ol className="-mx-1 flex max-h-[50svh] flex-col gap-1 overflow-y-auto">
            {history.map((item) => (
              <li key={item.correctionId} className="flex items-start gap-2 rounded-md px-1 py-1">
                <div className="min-w-0 flex-1">
                  <p className={item.isReverted ? "text-sm text-muted-foreground line-through" : "text-sm"}>{item.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.by} · {item.at}
                    {item.isStale && <span className="text-attention"> · forum text changed since</span>}
                  </p>
                </div>
                {!item.isReverted && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Undo this change"
                    disabled={isPending}
                    onClick={() => run(() => undoCorrection(threadId, item.correctionId))}
                  >
                    <Undo2 />
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </PopoverContent>
    </Popover>
  );
}

"use client";

import { ArrowLeft, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { CommandItem } from "@/components/ui/command";
import { Spinner } from "@/components/ui/spinner";

/** The top of a later step in a menu: Back, and what this step is for. */
export function StepHeader({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-1 border-b px-1.5 py-1.5">
      <Hint label="Back" shortcut={["Esc"]}>
        <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={onBack}>
          <ArrowLeft />
        </Button>
      </Hint>
      <span className="min-w-0 truncate text-sm font-medium">{title}</span>
      {children}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
      <Spinner /> {label}
    </div>
  );
}

/** A line under a group while it searches, or when nothing matches. */
export function SearchNote({ isSearching, empty }: { isSearching: boolean; empty: string }) {
  return (
    <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
      {isSearching ? (
        <>
          <Spinner /> Searching…
        </>
      ) : (
        empty
      )}
    </p>
  );
}

/** A result with a title and a line of detail. */
export function ResultItem({
  value,
  icon: Icon,
  title,
  detail,
  disabled,
  onSelect,
  children,
}: {
  value: string;
  icon?: LucideIcon;
  title: string;
  detail?: string;
  disabled?: boolean;
  onSelect: () => void;
  children?: ReactNode;
}) {
  return (
    <CommandItem value={value} disabled={disabled} onSelect={onSelect} className="items-start">
      {Icon && <Icon className="mt-0.5 text-muted-foreground" />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium">{title}</span>
          {children}
        </span>
        {detail && <span className="line-clamp-2 text-xs text-muted-foreground">{detail}</span>}
      </span>
    </CommandItem>
  );
}

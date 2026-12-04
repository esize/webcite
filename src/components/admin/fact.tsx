"use client";

import { Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "cn";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useEditMode } from "./edit-mode";

/**
 * One fact in a description list. While an admin is editing, `inline`
 * replaces the value (for a single choice), or `editor` opens beside the label.
 */
export function Fact({
  id,
  label,
  inline,
  editor,
  className,
  children,
}: {
  id?: string;
  label: string;
  inline?: ReactNode;
  editor?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { isEditing } = useEditMode();
  return (
    <div id={id} className={cn("min-w-0 scroll-mt-24", className)}>
      <dt className="flex min-h-6 items-center gap-1 text-xs text-muted-foreground">
        {label}
        {isEditing && editor && (
          <Popover>
            <Hint label={`Edit ${label}`}>
              <PopoverTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`Edit ${label}`} />}>
                <Pencil />
              </PopoverTrigger>
            </Hint>
            <PopoverContent align="start" className="max-h-[min(36rem,80svh)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto">
              <PopoverHeader>
                <PopoverTitle>{label}</PopoverTitle>
              </PopoverHeader>
              {editor}
            </PopoverContent>
          </Popover>
        )}
      </dt>
      <dd>{isEditing && inline ? inline : children}</dd>
    </div>
  );
}

/** Shows a fact only when it has a value, or while an admin is editing so it can be given one. */
export function OptionalFact({ hasValue, children }: { hasValue: boolean; children: ReactNode }) {
  const { isEditing } = useEditMode();
  return hasValue || isEditing ? children : null;
}

/** The facts' grid, with wider columns while editing so the choices fit. */
export function FactGrid({ children }: { children: ReactNode }) {
  const { isEditing } = useEditMode();
  return (
    <dl className={cn("mt-3 grid gap-x-6 gap-y-3 text-sm", isEditing ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
      {children}
    </dl>
  );
}

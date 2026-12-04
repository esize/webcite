"use client";

import type { ReactNode } from "react";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";

/** A toolbar button that keeps the editor's selection, with a tooltip naming it. */
export function ToolButton({
  label,
  shortcut,
  isActive,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string[];
  isActive?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const hasText = typeof children === "string";
  return (
    <Hint label={label} shortcut={shortcut}>
      <Button
        type="button"
        variant={isActive ? "secondary" : "ghost"}
        size={hasText ? "sm" : "icon-sm"}
        aria-label={hasText ? undefined : label}
        aria-pressed={isActive}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClick}
      >
        {children}
      </Button>
    </Hint>
  );
}

"use client";

import { type ReactElement, useSyncExternalStore } from "react";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const noSubscribe = () => () => {};

/** Whether shortcuts use ⌘ rather than Ctrl. */
export function useIsMac() {
  return useSyncExternalStore(noSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), () => true);
}

/**
 * A tooltip naming a control, with its keyboard shortcut. "Mod" in a shortcut
 * is ⌘ on Apple devices and Ctrl elsewhere.
 */
export function Hint({
  label,
  shortcut,
  side,
  children,
}: {
  label: string;
  shortcut?: string[];
  side?: "top" | "bottom" | "left" | "right";
  children: ReactElement;
}) {
  const isMac = useIsMac();
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>
        {label}
        {shortcut && (
          <KbdGroup>
            {shortcut.map((key) => (
              <Kbd key={key}>{key === "Mod" ? (isMac ? "⌘" : "Ctrl") : key}</Kbd>
            ))}
          </KbdGroup>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

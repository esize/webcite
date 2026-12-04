"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ExternalLink, X } from "lucide-react";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { Hint } from "@/components/hint";
import { Button, buttonVariants } from "@/components/ui/button";

const barButton = "text-white hover:bg-white/15 hover:text-white aria-expanded:bg-white/15";

/**
 * A full-screen view of an image or file over a dimmed page, with only a
 * title, "Open original" and ×. Esc, ×, or a click on the dimmed page closes it.
 * Children mark their empty space with `data-backdrop` so clicks there close too.
 */
export function MediaOverlay({
  open,
  onOpenChange,
  trigger,
  triggerContent,
  title,
  originalHref,
  actions,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  triggerContent: ReactNode;
  title: string;
  originalHref: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const closeOnBackdrop = (event: MouseEvent<HTMLElement>) => {
    if (event.target instanceof HTMLElement && event.target.hasAttribute("data-backdrop")) onOpenChange(false);
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Trigger render={trigger}>{triggerContent}</DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/85 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup
          className="fixed inset-0 z-50 flex flex-col text-white outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          onClick={closeOnBackdrop}
        >
          <div data-backdrop className="flex items-center gap-1 p-2 pl-4">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-medium">{title}</DialogPrimitive.Title>
            {actions}
            <a
              href={originalHref}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "ghost", size: "sm", className: barButton })}
            >
              <ExternalLink data-icon="inline-start" />
              Open original
            </a>
            <Hint label="Close" shortcut={["Esc"]} side="bottom">
              <DialogPrimitive.Close render={<Button variant="ghost" size="icon" aria-label="Close" className={barButton} />}>
                <X />
              </DialogPrimitive.Close>
            </Hint>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

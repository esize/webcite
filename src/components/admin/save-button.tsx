"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** The primary Save for a list editor, with a spinner while it saves. */
export function SaveButton({
  isPending,
  disabled,
  children,
  ...props
}: ComponentProps<typeof Button> & { isPending: boolean }) {
  return (
    <Button size="sm" {...props} disabled={isPending || disabled}>
      {isPending && <Spinner role="presentation" aria-hidden data-icon="inline-start" />}
      {children}
    </Button>
  );
}

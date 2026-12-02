"use client";

import type { ReactNode } from "react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

/** An exhibit number in a Case, such as "P-001", showing the exhibit when hovered or focused. */
export function ExhibitRef({ text, title, source, children }: { text: string; title: string; source: string; children: ReactNode }) {
  return (
    <HoverCard>
      <HoverCardTrigger render={<span tabIndex={0} className="draft-exhibit-ref" data-exhibit-ref={text} />}>{text}</HoverCardTrigger>
      <HoverCardContent align="start" className="max-h-96 w-96 overflow-y-auto">
        <p className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-medium">{title}</span>
          <span>{source}</span>
        </p>
        <div className="bb-content">{children}</div>
      </HoverCardContent>
    </HoverCard>
  );
}

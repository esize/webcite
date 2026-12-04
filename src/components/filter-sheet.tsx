"use client";

import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/**
 * The filters in a side panel, for screens too narrow for the sidebar.
 * Choosing a filter navigates, so the panel closes on any link.
 */
export function FilterSheet({ active, children }: { active: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" className="lg:hidden" />}>
        <SlidersHorizontal data-icon="inline-start" />
        Filters
        {active > 0 && <Badge className="ml-0.5 h-4 min-w-4 px-1 text-[10px] tabular-nums">{active}</Badge>}
      </SheetTrigger>
      <SheetContent side="left" className="w-[min(20rem,85vw)] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Counts show how many documents each choice leaves.</SheetDescription>
        </SheetHeader>
        <div
          className="flex flex-col gap-6 px-2 pb-8"
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
          }}
        >
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}

"use client";

import { Search } from "lucide-react";
import { openSearch } from "@/components/search-command";
import { Button } from "@/components/ui/button";

/** A large search field that opens the header's search palette, so both search the same way. */
export function SearchBox() {
  return (
    <Button
      variant="outline"
      onClick={openSearch}
      aria-label="Search the law"
      aria-haspopup="dialog"
      className="h-11 w-full justify-start gap-2 px-3 text-base font-normal text-muted-foreground"
    >
      <Search data-icon="inline-start" />
      <span className="truncate">Titles, case numbers like [2026] FCR 12, or words…</span>
    </Button>
  );
}

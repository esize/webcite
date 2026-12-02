"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { toggleBookmark } from "@/reader/actions";

export function BookmarkButton({ threadId, initial }: { threadId: number; initial: boolean }) {
  const [isSaved, setSaved] = useState(initial);
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      aria-pressed={isSaved}
      disabled={isPending}
      onClick={() => startTransition(async () => setSaved(await toggleBookmark(threadId)))}
    >
      {isSaved ? <BookmarkCheck data-icon="inline-start" /> : <Bookmark data-icon="inline-start" />}
      {isSaved ? "Bookmarked" : "Bookmark"}
    </Button>
  );
}

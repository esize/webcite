"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState, useTransition } from "react";
import posthog from "posthog-js";
import { toast } from "sonner";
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
      onClick={() =>
        startTransition(async () => {
          try {
            const isBookmarked = await toggleBookmark(threadId);
            setSaved(isBookmarked);
            posthog.capture("bookmark_changed", { is_bookmarked: isBookmarked });
          } catch {
            toast.error("Couldn't change the bookmark. Try again.");
          }
        })
      }
    >
      {isSaved ? <BookmarkCheck data-icon="inline-start" /> : <Bookmark data-icon="inline-start" />}
      {isSaved ? "Bookmarked" : "Bookmark"}
    </Button>
  );
}

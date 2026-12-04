"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/admin/actions";

/** Runs an admin action, keeps its error for showing beside the control, and refreshes the page on success. */
export function useAdminAction() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if ("error" in result) return setError(result.error);
        toast.success("Saved");
        router.refresh();
      } catch {
        setError("That change couldn't be saved. Check that you still have admin access.");
      }
    });

  return { run, isPending, error };
}

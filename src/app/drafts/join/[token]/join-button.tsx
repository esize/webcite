"use client";

import { UserPlus } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { joinDraft } from "@/drafting/actions";

export function JoinButton({ token }: { token: string }) {
  const [isPending, startTransition] = useTransition();
  const join = () =>
    startTransition(async () => {
      const result = await joinDraft(token);
      if (result) toast.error(result.error);
    });
  return (
    <div>
      <Button disabled={isPending} onClick={join}>
        <UserPlus data-icon="inline-start" />
        Join as editor
      </Button>
    </div>
  );
}

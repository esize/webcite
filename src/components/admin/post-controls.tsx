"use client";

import { setDecision, setPostRole } from "@/admin/actions";
import type { PostRole } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { useAdminAction } from "./use-action";

type Props =
  | { threadId: number; postId: number; kind: "case"; decision: boolean | undefined; isSuggested?: boolean }
  | { threadId: number; postId: number; kind: "legislation"; role: PostRole | undefined };

const ROLES: [PostRole | null, string][] = [
  [null, "Automatic"],
  ["amendment", "Amendment"],
  ["not_amendment", "Not an amendment"],
  ["act_text", "Part of the Act"],
];

/** Admin controls shown under each post. */
export function PostControls(props: Props) {
  const { run, isPending, error } = useAdminAction();
  const options: [string, boolean, () => void][] =
    props.kind === "case"
      ? [
          ["Automatic", props.decision === undefined, () => run(() => setDecision(props.threadId, props.postId, null))],
          ["Decision", props.decision === true, () => run(() => setDecision(props.threadId, props.postId, true))],
          [
            "Not a Decision",
            props.decision === false,
            () => run(() => setDecision(props.threadId, props.postId, false)),
          ],
        ]
      : ROLES.map(([role, label]) => [
          label,
          (props.role ?? null) === role,
          () => run(() => setPostRole(props.threadId, props.postId, role)),
        ]);

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-dashed pt-3 font-sans text-xs">
      <span className="text-muted-foreground">Admin:</span>
      {props.kind === "case" && props.isSuggested && (
        <span className="rounded bg-muted px-1.5 py-0.5">Possible Decision by a Judicial Officer</span>
      )}
      {options.map(([label, isCurrent, onClick]) => (
        <Button
          key={label}
          size="xs"
          variant={isCurrent ? "secondary" : "ghost"}
          aria-pressed={isCurrent}
          disabled={isPending}
          onClick={onClick}
        >
          {label}
        </Button>
      ))}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

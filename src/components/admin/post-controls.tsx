"use client";

import { setDecision, setPostRole } from "@/admin/actions";
import type { PostRole } from "@/admin/corrections";
import { Badge } from "@/components/ui/badge";
import { FieldError } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAdminAction } from "./use-action";

type Props =
  | { threadId: number; postId: number; kind: "case"; decision: boolean | undefined; isSuggested?: boolean }
  | { threadId: number; postId: number; kind: "legislation"; role: PostRole | undefined };

const DECISIONS: [string, boolean | null][] = [
  ["Automatic", null],
  ["Decision", true],
  ["Not a Decision", false],
];

const ROLES: [string, PostRole | null][] = [
  ["Automatic", null],
  ["Amendment", "amendment"],
  ["Not an amendment", "not_amendment"],
  ["Part of the Act", "act_text"],
];

/** Admin controls shown under each post. */
export function PostControls(props: Props) {
  const { run, isPending, error } = useAdminAction();
  const { threadId, postId } = props;
  const [options, current]: [string[], string] =
    props.kind === "case"
      ? [DECISIONS.map(([label]) => label), DECISIONS.find(([, value]) => value === (props.decision ?? null))?.[0] ?? "Automatic"]
      : [ROLES.map(([label]) => label), ROLES.find(([, value]) => value === (props.role ?? null))?.[0] ?? "Automatic"];

  const choose = (label: string) => {
    if (props.kind === "case") {
      const value = DECISIONS.find(([option]) => option === label)?.[1] ?? null;
      run(() => setDecision(threadId, postId, value));
    } else {
      const value = ROLES.find(([option]) => option === label)?.[1] ?? null;
      run(() => setPostRole(threadId, postId, value));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 font-sans text-xs">
      <span className="text-muted-foreground">{props.kind === "case" ? "Decision" : "This post is"}</span>
      <ToggleGroup
        aria-label={props.kind === "case" ? "Decision" : "Post role"}
        variant="outline"
        size="sm"
        spacing={0}
        value={[current]}
        disabled={isPending}
        onValueChange={(values: string[]) => values[0] && choose(values[0])}
      >
        {options.map((label) => (
          <ToggleGroupItem key={label} value={label}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {props.kind === "case" && props.isSuggested && (
        <Badge variant="outline" className="border-attention text-attention">
          May be a Decision: posted by a Judicial Officer
        </Badge>
      )}
      {isPending && <Spinner role="presentation" aria-hidden className="size-3.5 text-muted-foreground" />}
      {error && <FieldError className="text-xs">{error}</FieldError>}
    </div>
  );
}

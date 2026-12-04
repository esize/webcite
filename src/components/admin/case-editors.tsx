"use client";

import { useState } from "react";
import { setAppealOf, setCaseType, setOutcome } from "@/admin/actions";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { CASE_TYPES, type CaseType, outcomeLabel } from "@/content/cases";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { parseThreadReference } from "./amends-editor";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

function ChoiceSelect({
  label,
  value,
  automatic,
  options,
  onChange,
}: {
  label: string;
  value: string;
  automatic: string;
  options: [string, string][];
  onChange: (value: string, run: ReturnType<typeof useAdminAction>["run"]) => void;
}) {
  const { run, isPending, error } = useAdminAction();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <NativeSelect aria-label={label} size="sm" className="w-full" value={value} disabled={isPending} onChange={(event) => onChange(event.target.value, run)}>
          <NativeSelectOption value="">Automatic ({automatic})</NativeSelectOption>
          {options.map(([option, optionLabel]) => (
            <NativeSelectOption key={option} value={option}>
              {optionLabel}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {isPending && <Spinner role="presentation" aria-hidden className="size-3.5 text-muted-foreground" />}
      </div>
      {error && <FieldError className="text-xs">{error}</FieldError>}
    </div>
  );
}

export function CaseTypeSelect({ threadId, value, detected }: { threadId: number; value: CaseType | null; detected: CaseType }) {
  return (
    <ChoiceSelect
      label="Case type"
      value={value ?? ""}
      automatic={CASE_TYPES[detected]}
      options={Object.entries(CASE_TYPES)}
      onChange={(next, run) => run(() => setCaseType(threadId, next ? (next as CaseType) : null))}
    />
  );
}

export function OutcomeSelect({
  threadId,
  value,
  detected,
  caseType,
}: {
  threadId: number;
  value: Outcome | null;
  detected: Outcome;
  caseType: CaseType;
}) {
  return (
    <ChoiceSelect
      label="Outcome"
      value={value ?? ""}
      automatic={outcomeLabel(detected, caseType)}
      options={(Object.keys(OUTCOMES) as Outcome[]).map((outcome) => [outcome, outcomeLabel(outcome, caseType)])}
      onChange={(next, run) => run(() => setOutcome(threadId, next ? (next as Outcome) : null))}
    />
  );
}

/** Links an appeal to the Case it appeals, or says it appeals none Webcite has. */
export function AppealOfEditor({ threadId, current, isCorrected }: { threadId: number; current: number | null; isCorrected: boolean }) {
  const { run, isPending, error } = useAdminAction();
  const [draft, setDraft] = useState(current ? String(current) : "");
  const target = parseThreadReference(draft);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (target) run(() => setAppealOf(threadId, target));
      }}
    >
      <div className="flex gap-1.5">
        <Input
          autoFocus
          aria-label="Appeal of"
          placeholder="Thread ID or forum link"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <SaveButton type="submit" isPending={isPending} disabled={!target}>
          Save
        </SaveButton>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="xs" variant="ghost" disabled={isPending} onClick={() => run(() => setAppealOf(threadId, null))}>
          Not an appeal of any Case
        </Button>
        {isCorrected && (
          <Button type="button" size="xs" variant="ghost" disabled={isPending} onClick={() => run(() => setAppealOf(threadId, undefined))}>
            Use automatic
          </Button>
        )}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </form>
  );
}

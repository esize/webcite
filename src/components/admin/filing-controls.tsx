"use client";

import { useState } from "react";
import { setAnswers, setFilingType } from "@/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CaseFiling } from "@/content/cases";
import { FILING_TYPES, type FilingType, filingLabel } from "@/content/filings";
import { useAdminAction } from "./use-action";

export type RequestOption = { postId: number; label: string };

/** Lets an admin correct what kind of filing a Case post is, and which motion or objection it answers. */
export function FilingControls({
  threadId,
  postId,
  filing,
  requests,
  answers,
  detectedAnswer,
}: {
  threadId: number;
  postId: number;
  filing: CaseFiling;
  /** Motions and objections posted before this post. */
  requests: RequestOption[];
  /** The admin's link: a post ID, null for none, or undefined for automatic. */
  answers: number | null | undefined;
  detectedAnswer: number | undefined;
}) {
  const { run, isPending, error } = useAdminAction();
  const [type, setType] = useState<FilingType | "">(filing.isCorrected ? filing.type : "");
  const [detail, setDetail] = useState(filing.isCorrected ? (filing.detail ?? "") : "");
  const id = `filing-${postId}`;

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-1.5 font-sans text-xs"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setFilingType(threadId, postId, type ? { type, detail: detail.trim() || null } : null));
      }}
    >
      <label htmlFor={id} className="text-muted-foreground">
        Filing type
      </label>
      <NativeSelect id={id} size="sm" value={type} onChange={(event) => setType(event.target.value as FilingType | "")}>
        <NativeSelectOption value="">Automatic ({filingLabel(filing.detected)})</NativeSelectOption>
        {Object.entries(FILING_TYPES).map(([value, label]) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {type && (
        <Input
          aria-label="Filing detail"
          placeholder="Detail, such as Motion to Dismiss"
          maxLength={60}
          className="h-7 w-56"
          value={detail}
          onChange={(event) => setDetail(event.target.value)}
        />
      )}
      <Button type="submit" size="xs" variant="outline" disabled={isPending}>
        Save filing type
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
      {requests.length > 0 && (
        <>
          <label htmlFor={`${id}-answers`} className="text-muted-foreground">
            Answers
          </label>
          <NativeSelect
            id={`${id}-answers`}
            size="sm"
            className="max-w-72"
            disabled={isPending}
            value={answers === undefined ? "" : answers === null ? "none" : String(answers)}
            onChange={(event) => {
              const value = event.target.value;
              run(() => setAnswers(threadId, postId, value === "" ? undefined : value === "none" ? null : Number(value)));
            }}
          >
            <NativeSelectOption value="">
              Automatic ({requests.find((request) => request.postId === detectedAnswer)?.label ?? "nothing"})
            </NativeSelectOption>
            <NativeSelectOption value="none">Nothing</NativeSelectOption>
            {requests.map((request) => (
              <NativeSelectOption key={request.postId} value={request.postId}>
                {request.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </>
      )}
    </form>
  );
}

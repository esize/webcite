"use client";

import { useState } from "react";
import { setAnswers, setFilingType } from "@/admin/actions";
import { OptionCombobox } from "@/components/option-combobox";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { CaseFiling } from "@/content/cases";
import { FILING_TYPES, type FilingType, filingLabel } from "@/content/filings";
import { useAdminAction } from "./use-action";

export type RequestOption = { postId: number; label: string };

/** Lets an admin correct what kind of filing a Case post is, and which motion or objection it answers. Each change saves straight away. */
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
  const savedDetail = filing.isCorrected ? (filing.detail ?? "") : "";
  const [type, setType] = useState<FilingType | "">(filing.isCorrected ? filing.type : "");
  const [detail, setDetail] = useState(savedDetail);
  const id = `filing-${postId}`;

  const save = (nextType: FilingType | "", nextDetail: string) =>
    run(() => setFilingType(threadId, postId, nextType ? { type: nextType, detail: nextDetail.trim() || null } : null));

  return (
    <div className="flex flex-wrap items-center gap-1.5 font-sans text-xs">
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
        Filing type
      </Label>
      <OptionCombobox
        id={id}
        className="h-7 w-56"
        value={type}
        disabled={isPending}
        onValueChange={(value) => {
          const next = value as FilingType | "";
          setType(next);
          save(next, detail);
        }}
        options={[
          { value: "", label: `Automatic (${filingLabel(filing.detected)})` },
          ...Object.entries(FILING_TYPES).map(([value, label]) => ({ value, label })),
        ]}
      />
      {type && (
        <Input
          aria-label="Filing detail"
          placeholder="Detail, such as Motion to Dismiss"
          maxLength={60}
          className="h-7 w-56"
          value={detail}
          onChange={(event) => setDetail(event.target.value)}
          onBlur={() => detail.trim() !== savedDetail && save(type, detail)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
        />
      )}
      {requests.length > 0 && (
        <>
          <Label htmlFor={`${id}-answers`} className="text-xs font-normal text-muted-foreground">
            Answers
          </Label>
          <OptionCombobox
            id={`${id}-answers`}
            className="h-7 w-72"
            disabled={isPending}
            value={answers === undefined ? "" : answers === null ? "none" : String(answers)}
            onValueChange={(value) =>
              run(() => setAnswers(threadId, postId, value === "" ? undefined : value === "none" ? null : Number(value)))
            }
            options={[
              { value: "", label: `Automatic (${requests.find((request) => request.postId === detectedAnswer)?.label ?? "nothing"})` },
              { value: "none", label: "Nothing" },
              ...requests.map((request) => ({ value: String(request.postId), label: request.label })),
            ]}
          />
        </>
      )}
      {isPending && <Spinner role="presentation" aria-hidden className="size-3.5 text-muted-foreground" />}
      {error && <FieldError className="basis-full text-xs">{error}</FieldError>}
    </div>
  );
}

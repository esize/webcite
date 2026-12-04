"use client";

import { Plus, Undo2, X } from "lucide-react";
import { useState } from "react";
import { setAppealOf, setCaseType, setDetails, setOfficers, setOutcome, undoCorrection } from "@/admin/actions";
import type { Officer, Participant } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { CASE_TYPES, type CaseType, outcomeLabel } from "@/content/cases";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { isSamePerson } from "@/content/participants";
import { AmendsEditor, parseThreadReference } from "./amends-editor";
import { AddPerson } from "./add-person";
import { ParticipantsEditor } from "./participants-editor";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

export type HistoryItem = {
  correctionId: number;
  summary: string;
  by: string;
  at: string;
  isReverted: boolean;
  isStale: boolean;
};

export function AdminPanel({
  threadId,
  title,
  forumTitle,
  status,
  isCourt,
  officers,
  suggestedOfficers,
  posters,
  participants,
  caseType,
  detectedCaseType,
  isCaseTypeCorrected,
  outcome,
  appealOf,
  amends,
  history,
}: {
  threadId: number;
  title: string;
  forumTitle: string;
  status: string;
  isCourt: boolean;
  officers: Officer[] | undefined;
  suggestedOfficers: Officer[];
  posters: Officer[];
  participants: Participant[];
  caseType?: CaseType;
  detectedCaseType?: CaseType;
  isCaseTypeCorrected: boolean;
  outcome?: { value: Outcome; detected: Outcome; isCorrected: boolean };
  /** For an appeal, the original Case's thread ID as shown and whether an admin set it. */
  appealOf?: { threadId: number | null; isCorrected: boolean };
  /** For an amendment bill, the documents it may amend and which ones it does. */
  amends?: { options: { threadId: number; title: string }[]; selected: number[]; isCorrected: boolean };
  history: HistoryItem[];
}) {
  const details = useAdminAction();
  const caseTypeAction = useAdminAction();
  const outcomeAction = useAdminAction();
  const appeal = useAdminAction();
  const officersAction = useAdminAction();
  const historyAction = useAdminAction();
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftStatus, setDraftStatus] = useState(status);
  const [list, setList] = useState<Officer[]>(officers ?? suggestedOfficers);
  const [appealDraft, setAppealDraft] = useState(appealOf?.threadId ? String(appealOf.threadId) : "");
  const available = posters.filter((poster) => !list.some((officer) => isSamePerson(officer, poster)));

  return (
    <section
      aria-labelledby="admin"
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-dashed bg-card p-4 text-sm shadow-sm"
    >
      <h2 id="admin" className="font-semibold">
        Admin
      </h2>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          details.run(() => setDetails(threadId, { title: draftTitle, status: draftStatus }));
        }}
      >
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel htmlFor="admin-title">Title</FieldLabel>
            <Input
              id="admin-title"
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              maxLength={300}
            />
            {title !== forumTitle && <FieldDescription>Forum title: {forumTitle}</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel htmlFor="admin-status">Displayed status</FieldLabel>
            <Input
              id="admin-status"
              value={draftStatus}
              onChange={(event) => setDraftStatus(event.target.value)}
              placeholder="Leave empty to use the forum's"
              maxLength={80}
            />
          </Field>
          <SaveButton type="submit" isPending={details.isPending}>
            Save details
          </SaveButton>
          {details.error && <FieldError>{details.error}</FieldError>}
        </FieldGroup>
      </form>

      {isCourt && caseType && (
        <Field>
          <FieldLabel htmlFor="admin-case-type">Case type</FieldLabel>
          <NativeSelect
            id="admin-case-type"
            className="w-full"
            value={isCaseTypeCorrected ? caseType : ""}
            disabled={caseTypeAction.isPending}
            onChange={(event) => {
              const value = event.target.value;
              caseTypeAction.run(() => setCaseType(threadId, value ? (value as CaseType) : null));
            }}
          >
            <NativeSelectOption value="">Automatic ({CASE_TYPES[detectedCaseType ?? caseType]})</NativeSelectOption>
            {Object.entries(CASE_TYPES).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {caseTypeAction.error && <FieldError>{caseTypeAction.error}</FieldError>}
        </Field>
      )}

      {isCourt && caseType && outcome && (
        <Field>
          <FieldLabel htmlFor="admin-outcome">Outcome</FieldLabel>
          <NativeSelect
            id="admin-outcome"
            className="w-full"
            value={outcome.isCorrected ? outcome.value : ""}
            disabled={outcomeAction.isPending}
            onChange={(event) => {
              const value = event.target.value;
              outcomeAction.run(() => setOutcome(threadId, value ? (value as Outcome) : null));
            }}
          >
            <NativeSelectOption value="">Automatic ({outcomeLabel(outcome.detected, caseType)})</NativeSelectOption>
            {(Object.keys(OUTCOMES) as Outcome[]).map((value) => (
              <NativeSelectOption key={value} value={value}>
                {outcomeLabel(value, caseType)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {outcomeAction.error && <FieldError>{outcomeAction.error}</FieldError>}
        </Field>
      )}

      {isCourt && appealOf && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const target = parseThreadReference(appealDraft);
            if (target) appeal.run(() => setAppealOf(threadId, target));
          }}
        >
          <Field>
            <FieldLabel htmlFor="admin-appeal-of">Appeal of</FieldLabel>
            <div className="flex gap-1.5">
              <Input
                id="admin-appeal-of"
                placeholder="Thread ID or forum link"
                value={appealDraft}
                onChange={(event) => setAppealDraft(event.target.value)}
              />
              <SaveButton type="submit" variant="outline" isPending={appeal.isPending} disabled={!parseThreadReference(appealDraft)}>
                Save
              </SaveButton>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={appeal.isPending}
                onClick={() => appeal.run(() => setAppealOf(threadId, null))}
              >
                Not an appeal of any Case
              </Button>
              {appealOf.isCorrected && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={appeal.isPending}
                  onClick={() => appeal.run(() => setAppealOf(threadId, undefined))}
                >
                  Use automatic
                </Button>
              )}
            </div>
            {appeal.error && <FieldError>{appeal.error}</FieldError>}
          </Field>
        </form>
      )}

      {isCourt && (
        <FieldSet className="gap-2">
          <FieldLegend variant="label" className="mb-0">
            Judicial Officers
          </FieldLegend>
          {!officers && suggestedOfficers.length > 0 && (
            <FieldDescription className="text-xs">Suggested from who posted verdicts. Save to confirm.</FieldDescription>
          )}
          <ul className="flex flex-col gap-1">
            {list.map((officer, index) => (
              <li key={`${officer.name}-${index}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">
                  {officer.name}
                  {officer.forumUserId && <span className="text-muted-foreground"> · #{officer.forumUserId}</span>}
                </span>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Remove ${officer.name}`}
                  onClick={() => setList(list.filter((_, position) => position !== index))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          {available.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">Add someone who posted in this case:</p>
              <div className="flex flex-wrap gap-1.5">
                {available.map((poster) => (
                  <Button
                    key={`${poster.forumUserId ?? ""}-${poster.name}`}
                    size="xs"
                    variant="outline"
                    aria-label={`Add ${poster.name}`}
                    onClick={() => setList([...list, poster])}
                  >
                    <Plus data-icon="inline-start" />
                    {poster.name}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <AddPerson label="officer" onAdd={(person) => setList([...list, person])} />
          <SaveButton isPending={officersAction.isPending} onClick={() => officersAction.run(() => setOfficers(threadId, list))}>
            Save officers
          </SaveButton>
          {officersAction.error && <FieldError>{officersAction.error}</FieldError>}
        </FieldSet>
      )}

      {amends && <AmendsEditor threadId={threadId} {...amends} />}

      {isCourt && <ParticipantsEditor threadId={threadId} participants={participants} posters={posters} />}

      <details>
        <summary className="cursor-pointer font-medium">
          Change history ({history.length})
          {historyAction.isPending && <Spinner role="presentation" aria-hidden className="ml-2 inline size-3.5 text-muted-foreground" />}
        </summary>
        {historyAction.error && <FieldError className="mt-2">{historyAction.error}</FieldError>}
        <ol className="mt-2 flex flex-col gap-2">
          {history.length === 0 && <li className="text-muted-foreground">No changes yet.</li>}
          {history.map((item) => (
            <li key={item.correctionId} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className={item.isReverted ? "text-muted-foreground line-through" : undefined}>{item.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {item.by} · {item.at}
                  {item.isStale && " · forum text changed since"}
                </p>
              </div>
              {!item.isReverted && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Undo this change"
                  disabled={historyAction.isPending}
                  onClick={() => historyAction.run(() => undoCorrection(threadId, item.correctionId))}
                >
                  <Undo2 />
                </Button>
              )}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}

"use client";

import { Plus, Undo2, X } from "lucide-react";
import { useState } from "react";
import { setAppealOf, setCaseType, setDetails, setOfficers, setOutcome, undoCorrection } from "@/admin/actions";
import type { Officer, Participant } from "@/admin/corrections";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { CASE_TYPES, type CaseType, outcomeLabel } from "@/content/cases";
import { OUTCOMES, type Outcome } from "@/content/outcomes";
import { isSamePerson } from "@/content/participants";
import { AmendsEditor, parseThreadReference } from "./amends-editor";
import { ParticipantsEditor } from "./participants-editor";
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
  const { run, isPending, error } = useAdminAction();
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftStatus, setDraftStatus] = useState(status);
  const [list, setList] = useState<Officer[]>(officers ?? suggestedOfficers);
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");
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
          run(() => setDetails(threadId, { title: draftTitle, status: draftStatus }));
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
          <Button type="submit" size="sm" disabled={isPending}>
            Save details
          </Button>
        </FieldGroup>
      </form>

      {isCourt && caseType && (
        <Field>
          <FieldLabel htmlFor="admin-case-type">Case type</FieldLabel>
          <NativeSelect
            id="admin-case-type"
            className="w-full"
            value={isCaseTypeCorrected ? caseType : ""}
            disabled={isPending}
            onChange={(event) => {
              const value = event.target.value;
              run(() => setCaseType(threadId, value ? (value as CaseType) : null));
            }}
          >
            <NativeSelectOption value="">Automatic ({CASE_TYPES[detectedCaseType ?? caseType]})</NativeSelectOption>
            {Object.entries(CASE_TYPES).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}

      {isCourt && caseType && outcome && (
        <Field>
          <FieldLabel htmlFor="admin-outcome">Outcome</FieldLabel>
          <NativeSelect
            id="admin-outcome"
            className="w-full"
            value={outcome.isCorrected ? outcome.value : ""}
            disabled={isPending}
            onChange={(event) => {
              const value = event.target.value;
              run(() => setOutcome(threadId, value ? (value as Outcome) : null));
            }}
          >
            <NativeSelectOption value="">Automatic ({outcomeLabel(outcome.detected, caseType)})</NativeSelectOption>
            {(Object.keys(OUTCOMES) as Outcome[]).map((value) => (
              <NativeSelectOption key={value} value={value}>
                {outcomeLabel(value, caseType)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}

      {isCourt && appealOf && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const target = parseThreadReference(appealDraft);
            if (target) run(() => setAppealOf(threadId, target));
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
              <Button type="submit" size="sm" variant="outline" disabled={isPending || !parseThreadReference(appealDraft)}>
                Save
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="xs" variant="ghost" disabled={isPending} onClick={() => run(() => setAppealOf(threadId, null))}>
                Not an appeal of any Case
              </Button>
              {appealOf.isCorrected && (
                <Button type="button" size="xs" variant="ghost" disabled={isPending} onClick={() => run(() => setAppealOf(threadId, undefined))}>
                  Use the automatic link
                </Button>
              )}
            </div>
          </Field>
        </form>
      )}

      {isCourt && (
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">Judicial Officers</h3>
          {!officers && suggestedOfficers.length > 0 && (
            <p className="text-xs text-muted-foreground">Suggested from who posted verdicts. Save to confirm.</p>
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
              <p className="text-xs text-muted-foreground">Or add someone else:</p>
            </div>
          )}
          <div className="flex gap-1.5">
            <Input
              aria-label="Officer name"
              placeholder="Name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
            <Input
              aria-label="Forum user ID"
              placeholder="User ID"
              inputMode="numeric"
              className="w-24"
              value={newId}
              onChange={(event) => setNewId(event.target.value.replace(/\D/g, ""))}
            />
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Add officer"
              disabled={!newName.trim()}
              onClick={() => {
                setList([...list, { name: newName.trim(), forumUserId: newId ? Number(newId) : null }]);
                setNewName("");
                setNewId("");
              }}
            >
              <Plus />
            </Button>
          </div>
          <Button size="sm" variant="outline" disabled={isPending} onClick={() => run(() => setOfficers(threadId, list))}>
            Save officers
          </Button>
        </div>
      )}

      {amends && <AmendsEditor threadId={threadId} {...amends} />}

      {isCourt && <ParticipantsEditor threadId={threadId} participants={participants} posters={posters} />}

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}

      <details>
        <summary className="cursor-pointer font-medium">Change history ({history.length})</summary>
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
                  disabled={isPending}
                  onClick={() => run(() => undoCorrection(threadId, item.correctionId))}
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

import { Gavel, Scale } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Officer, Participant } from "@/admin/corrections";
import { AppealOfEditor, CaseTypeSelect, OutcomeSelect } from "@/components/admin/case-editors";
import { Fact, FactGrid, OptionalFact } from "@/components/admin/fact";
import { OfficersEditor } from "@/components/admin/officers-editor";
import { ParticipantsEditor } from "@/components/admin/participants-editor";
import { Separator } from "@/components/ui/separator";
import { CASE_TYPES, type CaseDescription, outcomeLabel } from "@/content/cases";
import { formatDate } from "@/content/describe";
import type { LoadedPost } from "@/content/documents";
import { groupByRole } from "@/content/participants";

export type CaseDetailsAdmin = {
  threadId: number;
  /** Where the appeal's original Case is, for an appeal. */
  appealOf: { current: number | null; isCorrected: boolean } | null;
  officers: Officer[] | undefined;
  suggestedOfficers: Officer[];
  posters: Officer[];
  participants: Participant[];
};

/**
 * What a Case is and how it ended, above its docket. Admins correct each fact
 * where it is shown.
 */
export function CaseDetails({
  caseInfo,
  verdict,
  officers,
  appealOf,
  appeals,
  isParticipantsDetected,
  admin,
}: {
  caseInfo: CaseDescription;
  verdict: { post: LoadedPost; excerpt: string } | undefined;
  officers: { officers: Officer[]; isSuggested: boolean };
  /** The original Case, already linked. */
  appealOf: ReactNode;
  appeals: { threadId: number; title: string }[];
  isParticipantsDetected: boolean;
  admin?: CaseDetailsAdmin;
}) {
  const groups = groupByRole(caseInfo.participants);
  const dates = (
    [
      ["Filed", caseInfo.filedAt],
      ["Decided", caseInfo.decidedAt],
      ["Closed", caseInfo.closedAt],
    ] as const
  ).filter(([, date]) => date);

  return (
    <section
      id="case-details"
      aria-labelledby="case-details-heading"
      className="scroll-mt-24 rounded-xl border-2 border-[var(--bb-verdict-border)] p-5"
    >
      <h2 id="case-details-heading" className="flex items-center gap-2 font-semibold">
        <Scale className="size-4" aria-hidden /> Case details
      </h2>
      <FactGrid>
        <Fact
          label="Type"
          inline={
            admin && (
              <CaseTypeSelect
                threadId={admin.threadId}
                value={caseInfo.isCaseTypeCorrected ? caseInfo.caseType : null}
                detected={caseInfo.detectedCaseType}
              />
            )
          }
        >
          {CASE_TYPES[caseInfo.caseType]}
        </Fact>
        <Fact
          label="Outcome"
          inline={
            admin && (
              <OutcomeSelect
                threadId={admin.threadId}
                value={caseInfo.isOutcomeCorrected ? caseInfo.outcome : null}
                detected={caseInfo.detectedOutcome}
                caseType={caseInfo.caseType}
              />
            )
          }
        >
          {outcomeLabel(caseInfo.outcome, caseInfo.caseType)}
        </Fact>
        {dates.length > 0 && (
          <div className="min-w-0">
            <dt className="flex min-h-6 items-center text-xs text-muted-foreground">Dates</dt>
            <dd className="flex flex-col">
              {dates.map(([label, date]) => (
                <span key={label}>
                  <span className="text-muted-foreground">{label}</span> {formatDate(date!)}
                </span>
              ))}
            </dd>
          </div>
        )}
        <OptionalFact hasValue={Boolean(caseInfo.appealOf)}>
          {(caseInfo.appealOf || admin?.appealOf) && (
            <Fact
              id="appeal-of"
              label="Appeal of"
              className="col-span-full"
              editor={admin?.appealOf && <AppealOfEditor threadId={admin.threadId} {...admin.appealOf} />}
            >
              {caseInfo.appealOf ? appealOf : <span className="text-muted-foreground">Not set</span>}
            </Fact>
          )}
        </OptionalFact>
        {appeals.length > 0 && (
          <div className="col-span-full min-w-0">
            <dt className="flex min-h-6 items-center text-xs text-muted-foreground">Appeals</dt>
            <dd className="flex flex-col">
              {appeals.map((appeal) => (
                <Link key={appeal.threadId} href={`/threads/${appeal.threadId}`} className="underline underline-offset-4">
                  {appeal.title}
                </Link>
              ))}
            </dd>
          </div>
        )}
        <Fact
          id="people"
          label="People"
          className="col-span-full"
          editor={
            admin && (
              <div className="flex flex-col gap-4">
                <section aria-labelledby="edit-officers" className="flex flex-col gap-2">
                  <h3 id="edit-officers" className="text-sm font-medium">
                    Judicial Officers
                  </h3>
                  <OfficersEditor
                    threadId={admin.threadId}
                    officers={admin.officers}
                    suggested={admin.suggestedOfficers}
                    posters={admin.posters}
                  />
                </section>
                <Separator />
                <section aria-labelledby="edit-participants" className="flex flex-col gap-2">
                  <h3 id="edit-participants" className="text-sm font-medium">
                    Participants
                  </h3>
                  <ParticipantsEditor threadId={admin.threadId} participants={admin.participants} posters={admin.posters} />
                </section>
              </div>
            )
          }
        >
          {officers.officers.length === 0 && groups.length === 0 ? (
            <span className="text-muted-foreground">None identified.</span>
          ) : (
            <ul className="flex flex-col">
              {officers.officers.length > 0 && (
                <li>
                  <span className="text-muted-foreground">{officers.officers.length === 1 ? "Judicial Officer" : "Judicial Officers"}:</span>{" "}
                  {officers.officers.map((officer) => officer.name).join(", ")}
                  {officers.isSuggested && <span className="text-muted-foreground"> (suggested)</span>}
                </li>
              )}
              {groups.map((group) => (
                <li key={group.role}>
                  <span className="text-muted-foreground">{group.role}:</span> {group.people.map((person) => person.name).join(", ")}
                </li>
              ))}
            </ul>
          )}
          {isParticipantsDetected && groups.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">People and roles were detected from the filings.</p>
          )}
        </Fact>
        {caseInfo.awards.length > 0 && (
          <div className="col-span-full min-w-0">
            <dt className="flex min-h-6 items-center text-xs text-muted-foreground">
              <span>
                Ordered in the{" "}
                <a href={`#post-${caseInfo.decisionPostId}`} className="underline underline-offset-4">
                  Decision
                </a>
              </span>
            </dt>
            <dd>
              <ul className="flex list-disc flex-col gap-0.5 pl-4">
                {caseInfo.awards.map((award) => (
                  <li key={award}>{award}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </FactGrid>
      <div className="mt-4 border-t pt-4 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <Gavel className="size-4" aria-hidden /> Verdict
        </p>
        {verdict ? (
          <p className="mt-1">
            {verdict.excerpt}{" "}
            <a href={`#post-${verdict.post.postId}`} className="underline underline-offset-4">
              Read the verdict by {verdict.post.authorName}
            </a>
          </p>
        ) : (
          <p className="mt-1 text-muted-foreground">No Decision identified yet.</p>
        )}
      </div>
    </section>
  );
}

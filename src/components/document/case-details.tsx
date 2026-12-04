import { Gavel, Scale } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { AppealOfEditor, CaseTypeSelect, OutcomeSelect } from "@/components/admin/case-editors";
import { Fact, FactGrid, OptionalFact } from "@/components/admin/fact";
import { type Holder, RolesEditor, type RoleRow } from "@/components/admin/roles-editor";
import { CASE_TYPES, type CaseDescription, outcomeLabel } from "@/content/cases";
import { formatDate } from "@/content/describe";
import type { LoadedPost } from "@/content/documents";
import { groupByRole } from "@/content/people";
import { roleLabel } from "@/content/roles";

export type CaseDetailsAdmin = {
  threadId: number;
  /** Where the appeal's original Case is, for an appeal. */
  appealOf: { current: number | null; isCorrected: boolean } | null;
  roles: RoleRow[];
  posters: Holder[];
};

/**
 * What a Case is and how it ended, above its docket. Admins correct each fact
 * where it is shown.
 */
export function CaseDetails({
  caseInfo,
  verdict,
  appealOf,
  appeals,
  admin,
}: {
  caseInfo: CaseDescription;
  verdict: { post: LoadedPost; excerpt: string } | undefined;
  /** The original Case, already linked. */
  appealOf: ReactNode;
  appeals: { threadId: number; title: string }[];
  admin?: CaseDetailsAdmin;
}) {
  const groups = groupByRole(caseInfo.roles);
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
              <RolesEditor
                threadId={admin.threadId}
                caseType={caseInfo.caseType}
                roles={admin.roles}
                posters={admin.posters}
                isCorrected={caseInfo.isRolesCorrected}
              />
            )
          }
        >
          {groups.length === 0 ? (
            <span className="text-muted-foreground">None identified.</span>
          ) : (
            <ul className="flex flex-col">
              {groups.map((group) => (
                <li key={group.role}>
                  <span className="text-muted-foreground">{roleLabel(group.role, caseInfo.caseType)}:</span>{" "}
                  {group.holders.map((holder, index) => (
                    <Fragment key={holder.person?.personId ?? holder.name}>
                      {index > 0 && ", "}
                      {holder.person ? (
                        <Link href={`/people/${holder.person.personId}`} className="underline-offset-4 hover:underline">
                          {holder.name}
                        </Link>
                      ) : (
                        holder.name
                      )}
                    </Fragment>
                  ))}
                </li>
              ))}
            </ul>
          )}
          {!caseInfo.isRolesCorrected && groups.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">People and Roles were detected from the filings.</p>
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

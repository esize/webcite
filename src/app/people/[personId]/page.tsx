import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getViewer } from "@/auth/access";
import { AdminBar, AdminBarLocked } from "@/components/admin/admin-bar";
import { EDIT_COOKIE } from "@/components/admin/edit-cookie";
import { EditModeProvider, EditOnly } from "@/components/admin/edit-mode";
import { AddAliasForm, AliasControls, MergeForm, PersonFacts, SplitForm, UndoSplitButton } from "@/components/admin/person-editors";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Page, PageHeader } from "@/components/page";
import { outcomeLabel } from "@/content/cases";
import { formatDate } from "@/content/describe";
import { PLATFORM_LABELS, type Platform } from "@/content/people";
import { loadPerson } from "@/content/person-page";
import { roleLabel } from "@/content/roles";

const getPerson = cache(loadPerson);

const parseId = (raw: string) => {
  const personId = Number(raw);
  return Number.isSafeInteger(personId) && personId > 0 ? personId : null;
};

export async function generateMetadata({ params }: PageProps<"/people/[personId]">): Promise<Metadata> {
  const personId = parseId((await params).personId);
  const result = personId ? await getPerson(personId) : null;
  return result?.status === "ok" ? { title: result.person.displayName } : {};
}

const PLATFORM_ORDER: Platform[] = ["legal", "forum", "in_game", "discord", "other"];

export default async function PersonPage({ params }: PageProps<"/people/[personId]">) {
  const personId = parseId((await params).personId);
  if (!personId) notFound();
  const result = await getPerson(personId);
  if (result.status === "missing") notFound();
  if (result.status === "merged") redirect(`/people/${result.into}`);

  const { person, aliases, cases, changes, splitInto } = result;
  const viewer = await getViewer();
  const canEdit = viewer.status === "reader" && viewer.canEdit;
  const isAdminWithoutMfa = viewer.status === "reader" && viewer.isAdmin && !viewer.canEdit;
  const isEditing = canEdit && (await cookies()).get(EDIT_COOKIE)?.value === "1";
  const platforms = PLATFORM_ORDER.map((platform) => ({ platform, aliases: aliases.filter((alias) => alias.platform === platform) })).filter(
    (group) => group.aliases.length > 0,
  );

  const page = (
    <Page>
      {canEdit ? <AdminBar checks={[]} /> : isAdminWithoutMfa ? <AdminBarLocked /> : null}
      <PageHeader
        title={person.displayName}
        back={{ href: "/people", label: "People" }}
        description={`${person.kind === "organization" ? "Organization" : "Individual"} · ${cases.length === 1 ? "1 Case" : `${cases.length} Cases`}`}
      />
      {splitInto.length > 0 && (
        <Alert className={canEdit ? "has-data-[slot=alert-action]:pr-32" : undefined}>
          <AlertTitle>This name stands for more than one Person</AlertTitle>
          <AlertDescription>
            <p>
              In every Case, its Roles go to{" "}
              {splitInto.map((target, index) => (
                <span key={target.personId}>
                  {index > 0 && (index === splitInto.length - 1 ? " and " : ", ")}
                  <Link href={`/people/${target.personId}`}>{target.displayName}</Link>
                </span>
              ))}
              .
            </p>
          </AlertDescription>
          {canEdit && (
            <AlertAction>
              <EditOnly>
                <UndoSplitButton personId={person.personId} />
              </EditOnly>
            </AlertAction>
          )}
        </Alert>
      )}
      {canEdit && (
        <EditOnly>
          <PersonFacts
            personId={person.personId}
            displayName={person.displayName}
            kind={person.kind}
            names={aliases.map((alias) => alias.name)}
          />
        </EditOnly>
      )}

      <section aria-labelledby="names" className="flex flex-col gap-3">
        <h2 id="names" className="font-semibold">
          Names
        </h2>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {platforms.map((group) => (
            <div key={group.platform} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{PLATFORM_LABELS[group.platform]}</dt>
              {group.aliases.map((alias) => (
                <dd key={alias.aliasId} className="flex items-center gap-1">
                  <span className="truncate">{alias.name}</span>
                  {canEdit && (
                    <EditOnly>
                      <AliasControls personId={person.personId} alias={alias} />
                    </EditOnly>
                  )}
                </dd>
              ))}
            </div>
          ))}
        </dl>
        {canEdit && (
          <EditOnly>
            <AddAliasForm personId={person.personId} />
          </EditOnly>
        )}
      </section>

      <section aria-labelledby="cases" className="flex flex-col gap-3">
        <h2 id="cases" className="font-semibold">
          Cases
        </h2>
        {cases.length === 0 ? (
          <p className="text-sm text-muted-foreground">No Roles in any Case yet.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border text-sm">
            {cases.map((item) => (
              <li key={item.threadId} className="flex flex-col gap-0.5 px-4 py-3">
                <Link href={`/threads/${item.threadId}`} className="font-medium underline-offset-4 hover:underline">
                  {item.title}
                </Link>
                <span className="text-muted-foreground">
                  {[
                    item.roles.map((role) => roleLabel(role, item.caseType)).join(", "),
                    item.court,
                    item.filedAt && `Filed ${formatDate(item.filedAt)}`,
                    outcomeLabel(item.outcome, item.caseType),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <EditOnly>
          {splitInto.length === 0 && (
            <section aria-labelledby="split" className="flex flex-col gap-3">
              <h2 id="split" className="font-semibold">
                Split into separate Persons
              </h2>
              <p className="text-sm text-muted-foreground">
                For a name that covers more than one party, such as two organizations on one caption line. Choose each of them.
              </p>
              <SplitForm personId={person.personId} displayName={person.displayName} />
            </section>
          )}
          {splitInto.length === 0 && (
            <section aria-labelledby="merge" className="flex flex-col gap-3">
              <h2 id="merge" className="font-semibold">
                Merge into another Person
              </h2>
              <p className="text-sm text-muted-foreground">For when this is someone already listed under another name.</p>
              <MergeForm personId={person.personId} displayName={person.displayName} />
            </section>
          )}
          {changes.length > 0 && (
            <section aria-labelledby="changes" className="flex flex-col gap-2 text-sm">
              <h2 id="changes" className="font-semibold">
                Changes
              </h2>
              <ul className="flex flex-col gap-1 text-muted-foreground">
                {changes.map((change) => (
                  <li key={change.changeId}>
                    {describeChange(change.action, change.detail as Record<string, unknown>)} · {change.createdByName} · {formatDate(change.createdAt)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </EditOnly>
      )}
    </Page>
  );

  return canEdit ? <EditModeProvider initial={isEditing}>{page}</EditModeProvider> : page;
}

function describeChange(action: string, detail: Record<string, unknown>) {
  const name = String(detail.name ?? "");
  switch (action) {
    case "create":
      return `Created as ${name}`;
    case "rename":
      return `Shown as ${String(detail.to)}`;
    case "set_kind":
      return `Marked as ${detail.to === "organization" ? "an organization" : "an individual"}`;
    case "add_alias":
      return `Added ${name}`;
    case "remove_alias":
      return `Removed ${name}`;
    case "move_alias":
      return `Moved ${name} to another Person`;
    case "merge":
      return detail.into ? "Merged into another Person" : `Merged ${name} into this Person`;
    case "split":
      return `Split into ${Array.isArray(detail.names) ? detail.names.join(" and ") : "other Persons"}`;
    case "unsplit":
      return "Undid the split";
    default:
      return action;
  }
}

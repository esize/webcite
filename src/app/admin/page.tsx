import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireReader } from "@/auth/access";
import { AddedDocuments } from "@/components/admin/added-documents";
import { ChoiceToggle } from "@/components/choice-toggle";
import { Page, PageHeader } from "@/components/page";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { listAddedDocuments } from "@/content/added-documents";
import { formatDate, formatTime, KIND_LABELS } from "@/content/describe";
import { getDb } from "@/db/client";
import { isTemplateKind, TEMPLATE_KINDS } from "@/drafting/kinds";
import { listUsers, loadUsage, USAGE_CATEGORIES, type UsageCategory, type UserStatus } from "@/usage/store";

export const metadata: Metadata = { title: "Admin" };

const PERIODS = { "7": "7 days", "30": "30 days", "90": "90 days", all: "All time" } as const;
type Period = keyof typeof PERIODS;

const STATUS: Record<UserStatus, { label: string; variant: "default" | "secondary" | "outline" }> = {
  admin: { label: "Admin", variant: "default" },
  reader: { label: "Reader", variant: "secondary" },
  no_access: { label: "No access", variant: "outline" },
};

const SEARCH_TYPES: Record<string, string> = { ...KIND_LABELS, court: "Cases", town: "Town legislation", reference: "Constitutions, court guides and town rules", quick: "Header search suggestion" };
const draftKindLabel = (kind: string | null) => (kind && isTemplateKind(kind) ? TEMPLATE_KINDS[kind] : "Blank");
const searchTypeLabel = (kind: string | null) => (kind ? (SEARCH_TYPES[kind] ?? kind) : "Any type");

/** The columns of the Readers table, which leave out the less common actions. */
const USER_COLUMNS: UsageCategory[] = ["search", "legislation", "filing", "citation", "copied"];

function Breakdown({ title, rows, label }: { title: string; rows: { kind: string | null; count: number }[]; label: (kind: string | null) => string }) {
  return (
    <Card size="sm" className="px-4">
      <h2 className="font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">None yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.kind ?? ""} className="flex justify-between gap-4">
              <span>{label(row.kind)}</span>
              <span className="tabular-nums text-muted-foreground">{row.count}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await connection();
  const viewer = await requireReader();
  if (!viewer.canEdit) notFound();

  const { period: wanted } = await searchParams;
  const period: Period = typeof wanted === "string" && Object.hasOwn(PERIODS, wanted) ? (wanted as Period) : "30";
  const db = getDb();
  const [usage, users, added] = await Promise.all([loadUsage(db, period === "all" ? null : Number(period)), listUsers(db), listAddedDocuments(db)]);

  return (
    <Page>
      <PageHeader
        title="Admin"
        description="Who uses WebCite and what for. Usage counts kinds of actions only, never what was searched or written."
        actions={
          <ChoiceToggle
            label="Period"
            value={period}
            options={(Object.keys(PERIODS) as Period[]).map((value) => ({ value, label: PERIODS[value], href: `/admin?period=${value}` }))}
          />
        }
      />

      <section aria-labelledby="usage" className="flex flex-col gap-3">
        <h2 id="usage" className="font-serif text-xl font-semibold">
          Usage
        </h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Card size="sm" className="gap-1 px-4">
            <dt className="text-muted-foreground">Active readers</dt>
            <dd className="text-2xl font-semibold tabular-nums">{usage.activeUsers}</dd>
          </Card>
          {(Object.keys(USAGE_CATEGORIES) as UsageCategory[]).map((category) => (
            <Card key={category} size="sm" className="gap-1 px-4">
              <dt className="text-muted-foreground">{USAGE_CATEGORIES[category]}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{usage.totals[category]}</dd>
            </Card>
          ))}
        </dl>
        <div className="grid gap-2 sm:grid-cols-2">
          <Breakdown title="Drafts started, by kind" rows={usage.draftKinds} label={draftKindLabel} />
          <Breakdown title="Searches, by type" rows={usage.searchKinds} label={searchTypeLabel} />
        </div>
      </section>

      <section aria-labelledby="readers" className="flex flex-col gap-3">
        <h2 id="readers" className="font-serif text-xl font-semibold">
          Readers <span className="text-base font-normal text-muted-foreground">({users.length})</span>
        </h2>
        <Card className="overflow-x-auto py-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Last active
                </th>
                {USER_COLUMNS.map((category) => (
                  <th key={category} scope="col" className="px-4 py-2 text-right font-medium">
                    {USAGE_CATEGORIES[category]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const counts = usage.byUser.get(user.userId);
                const status = STATUS[user.status];
                return (
                  <tr key={user.userId} className="border-b last:border-0">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        <Avatar size="sm">{user.image && <AvatarImage src={user.image} alt="" />}</Avatar>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{user.name}</span>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Joined {formatDate(user.joinedAt)}
                            {user.discordId && ` · Discord ${user.discordId}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                      {user.lastActiveAt ? formatTime(user.lastActiveAt) : "Never"}
                    </td>
                    {USER_COLUMNS.map((category) => (
                      <td key={category} className="px-4 py-2 text-right tabular-nums">
                        {counts?.[category] ?? 0}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="added" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="added" className="font-serif text-xl font-semibold">
            Added documents <span className="text-base font-normal text-muted-foreground">({added.length})</span>
          </h2>
          <p className="text-muted-foreground">
            Legislation and guides posted outside the forums WebCite reads. The worker reads each one at its next sync and lists it where you
            choose.
          </p>
        </div>
        <AddedDocuments rows={added} />
      </section>
    </Page>
  );
}

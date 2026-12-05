import type { Metadata } from "next";
import Link from "next/link";
import { LayoutTemplate, TriangleAlert } from "lucide-react";
import { Page, PageHeader } from "@/components/page";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { TEMPLATE_KINDS } from "@/drafting/kinds";
import { markGuideReviewed } from "@/drafting/template-actions";
import { ensureStarterTemplates, guideChange, listTemplates, TEMPLATES_GUIDE_THREAD } from "@/drafting/templates";
import { requireTemplateEditor } from "./admin";

export const metadata: Metadata = { title: "Templates · WebCite" };

export default async function TemplatesPage() {
  await requireTemplateEditor();
  const db = getDb();
  await ensureStarterTemplates(db);
  const [templates, change] = await Promise.all([listTemplates(db, { includeArchived: true }), guideChange(db)]);
  return (
    <Page>
      <PageHeader
        title="Templates"
        description="Readers start drafts from these. Only admins can change them."
        actions={
          <Button nativeButton={false} render={<Link href="/templates/new" />}>
            New template
          </Button>
        }
      />

      {change && (
        <Alert className="has-data-[slot=alert-action]:pr-36">
          <TriangleAlert />
          <AlertTitle>The forum&apos;s Templates guide changed</AlertTitle>
          <AlertDescription>
            <Link href={`/threads/${TEMPLATES_GUIDE_THREAD}`}>Read the guide</Link>
            {change.seenAt ? ` (changed ${formatTime(change.seenAt)})` : ""} and check whether these templates need the same change.
          </AlertDescription>
          <AlertAction>
            <form action={markGuideReviewed.bind(null, change.versionId)}>
              <Button size="sm" variant="outline" type="submit">
                Mark as checked
              </Button>
            </form>
          </AlertAction>
        </Alert>
      )}

      {templates.length === 0 && (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LayoutTemplate />
            </EmptyMedia>
            <EmptyTitle>No templates yet</EmptyTitle>
            <EmptyDescription>Add one for readers to start drafts from.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      <ul className="flex flex-col gap-2">
        {templates.map((template) => (
          <Card key={template.id} size="sm" render={<li />} className="flex-row flex-wrap items-center gap-x-4 gap-y-2 px-4 text-base">
            <Link href={`/templates/${template.id}`} className="font-medium underline-offset-4 hover:underline">
              {template.name}
            </Link>
            <Badge variant="secondary">{TEMPLATE_KINDS[template.kind]}</Badge>
            {!template.isActive && <Badge variant="outline">Archived</Badge>}
            <span className="ml-auto text-xs text-muted-foreground">Changed {formatTime(template.updatedAt)}</span>
          </Card>
        ))}
      </ul>
    </Page>
  );
}

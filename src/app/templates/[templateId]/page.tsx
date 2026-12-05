import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { restoreTemplateVersion } from "@/drafting/template-actions";
import { getTemplate, listVersions } from "@/drafting/templates";
import { courtForums, requireTemplateEditor } from "../admin";
import { TemplateForm } from "../template-form";

export const metadata: Metadata = { title: "Template · WebCite" };

export default async function TemplatePage({ params }: PageProps<"/templates/[templateId]">) {
  await requireTemplateEditor();
  const templateId = Number((await params).templateId);
  if (!Number.isSafeInteger(templateId) || templateId <= 0) notFound();
  const db = getDb();
  const [template, versions] = await Promise.all([getTemplate(db, templateId), listVersions(db, templateId)]);
  if (!template) notFound();
  const { id, updatedAt, ...initial } = template;
  void updatedAt;

  return (
    <Page>
      <PageHeader title={template.name} back={{ href: "/templates", label: "Templates" }} />
      <TemplateForm key={versions[0]?.versionId} templateId={id} initial={initial} courts={courtForums()} />

      <section aria-labelledby="history" className="flex flex-col gap-2">
        <h2 id="history" className="text-lg font-semibold">History</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {versions.map((version, index) => (
            <Card key={version.versionId} size="sm" render={<li />} className="flex-row flex-wrap items-center gap-3 px-4 py-2">
              <span>
                {formatTime(version.createdAt)} by {version.createdByName}
                {version.restoredVersionId && ` (restored an earlier version)`}
              </span>
              {index === 0 ? (
                <Badge variant="secondary" className="ml-auto">
                  Current
                </Badge>
              ) : (
                <form action={restoreTemplateVersion.bind(null, id, version.versionId)} className="ml-auto">
                  <Button size="sm" variant="outline" type="submit">
                    Restore
                  </Button>
                </form>
              )}
            </Card>
          ))}
        </ul>
      </section>
    </Page>
  );
}

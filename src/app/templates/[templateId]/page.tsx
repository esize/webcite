import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { restoreTemplateVersion } from "@/drafting/template-actions";
import { getTemplate, listVersions } from "@/drafting/templates";
import { courtForums, requireTemplateEditor } from "../admin";
import { TemplateForm } from "../template-form";

export const metadata: Metadata = { title: "Template · Webcite" };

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
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Link href="/templates" className="text-sm text-muted-foreground hover:text-foreground">
        ← Templates
      </Link>
      <h1 className="font-serif text-3xl font-semibold">{template.name}</h1>
      <TemplateForm key={versions[0]?.versionId} templateId={id} initial={initial} courts={courtForums()} />

      <section aria-labelledby="history" className="flex flex-col gap-2">
        <h2 id="history" className="text-lg font-semibold">History</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {versions.map((version, index) => (
            <li key={version.versionId} className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2">
              <span>
                {formatTime(version.createdAt)} by {version.createdByName}
                {version.restoredVersionId && ` (restored an earlier version)`}
              </span>
              {index === 0 ? (
                <span className="ml-auto text-xs text-muted-foreground">Current</span>
              ) : (
                <form action={restoreTemplateVersion.bind(null, id, version.versionId)} className="ml-auto">
                  <Button size="sm" variant="outline" type="submit">
                    Restore
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

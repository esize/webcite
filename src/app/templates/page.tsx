import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { TEMPLATE_KINDS } from "@/drafting/kinds";
import { markGuideReviewed } from "@/drafting/template-actions";
import { ensureStarterTemplates, guideChange, listTemplates, TEMPLATES_GUIDE_THREAD } from "@/drafting/templates";
import { requireTemplateEditor } from "./admin";

export const metadata: Metadata = { title: "Templates · Webcite" };

export default async function TemplatesPage() {
  await requireTemplateEditor();
  const db = getDb();
  await ensureStarterTemplates(db);
  const [templates, change] = await Promise.all([listTemplates(db, { includeArchived: true }), guideChange(db)]);
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1">
          <h1 className="font-serif text-3xl font-semibold">Templates</h1>
          <p className="mt-2 text-sm text-muted-foreground">Readers start Drafts from these. Only admins can change them.</p>
        </div>
        <Button nativeButton={false} render={<Link href="/templates/new" />}>
          New template
        </Button>
      </div>

      {change && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/60 px-4 py-3 text-sm">
          <span className="flex-1">
            The forum&apos;s <Link href={`/threads/${TEMPLATES_GUIDE_THREAD}`} className="underline">Templates guide</Link> changed
            {change.seenAt ? ` (seen ${formatTime(change.seenAt)})` : ""}. Check whether these templates need the same change.
          </span>
          <form action={markGuideReviewed.bind(null, change.versionId)}>
            <Button size="sm" variant="outline" type="submit">
              Mark as checked
            </Button>
          </form>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {templates.map((template) => (
          <li key={template.id} className="flex flex-wrap items-center gap-x-4 rounded-xl border bg-card px-4 py-3 shadow-sm">
            <Link href={`/templates/${template.id}`} className="font-medium underline-offset-4 hover:underline">
              {template.name}
            </Link>
            <span className="text-xs text-muted-foreground">{TEMPLATE_KINDS[template.kind]}</span>
            {!template.isActive && <span className="text-xs text-muted-foreground">Archived</span>}
            <span className="ml-auto text-xs text-muted-foreground">Changed {formatTime(template.updatedAt)}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

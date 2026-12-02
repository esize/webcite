import type { Metadata } from "next";
import Link from "next/link";
import { TemplateForm } from "../template-form";
import { courtForums, requireTemplateEditor } from "../admin";

export const metadata: Metadata = { title: "New template · Webcite" };

export default async function NewTemplatePage() {
  await requireTemplateEditor();
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Link href="/templates" className="text-sm text-muted-foreground hover:text-foreground">
        ← Templates
      </Link>
      <h1 className="font-serif text-3xl font-semibold">New template</h1>
      <TemplateForm
        templateId={null}
        courts={courtForums()}
        initial={{
          name: "",
          description: "",
          kind: "motion",
          cardTag: "motion",
          forumIds: [],
          content: { type: "doc", content: [{ type: "paragraph" }] },
          isActive: true,
        }}
      />
    </main>
  );
}

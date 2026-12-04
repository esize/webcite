import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/page";
import { TemplateForm } from "../template-form";
import { courtForums, requireTemplateEditor } from "../admin";

export const metadata: Metadata = { title: "New template · Webcite" };

export default async function NewTemplatePage() {
  await requireTemplateEditor();
  return (
    <Page>
      <PageHeader title="New template" back={{ href: "/templates", label: "Templates" }} />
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
    </Page>
  );
}

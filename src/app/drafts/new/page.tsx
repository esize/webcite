import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { createDraft, startFromTemplate } from "@/drafting/actions";
import { loadCaseDetails } from "@/drafting/case-fields";
import { isLegislation, TEMPLATE_KINDS } from "@/drafting/kinds";
import { ensureStarterTemplates, listTemplates, type Template } from "@/drafting/templates";
import { getFilingName } from "@/reader/store";
import { FilingNameForm } from "@/app/settings/filing-name-form";

export const metadata: Metadata = { title: "New draft · Webcite" };

type Start = { caseThreadId: number | null; respondTo: number | null };

function TemplateButton({ template, start }: { template: Template; start: Start }) {
  return (
    <form action={startFromTemplate.bind(null, template.id, start.caseThreadId, start.respondTo)}>
      <button
        type="submit"
        className="flex h-full w-full flex-col gap-1 rounded-xl border bg-card px-4 py-3 text-left shadow-sm hover:bg-muted"
      >
        <span className="font-medium">{template.name}</span>
        <span className="text-xs text-muted-foreground">{TEMPLATE_KINDS[template.kind]}</span>
        {template.description && <span className="text-sm text-muted-foreground">{template.description}</span>}
      </button>
    </form>
  );
}

function TemplateGroup({ title, templates, start }: { title: string; templates: Template[]; start: Start }) {
  if (templates.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {templates.map((template) => (
          <TemplateButton key={template.id} template={template} start={start} />
        ))}
      </div>
    </section>
  );
}

export default async function NewDraftPage({ searchParams }: PageProps<"/drafts/new">) {
  const viewer = await requireReader();
  const db = getDb();
  const params = await searchParams;
  const caseParam = Number(params.case);
  const respondParam = Number(params.respond);
  const respondTo = Number.isSafeInteger(respondParam) && respondParam > 0 ? respondParam : null;
  const caseDetails = Number.isSafeInteger(caseParam) && caseParam > 0 ? await loadCaseDetails(caseParam, respondTo) : null;
  const respondingTo = caseDetails?.respondingTo ?? null;

  await ensureStarterTemplates(db);
  const [all, filingName] = await Promise.all([listTemplates(db), getFilingName(db, viewer.userId)]);
  const fitsCase = (template: Template) =>
    !caseDetails || template.forumIds.length === 0 || template.forumIds.includes(caseDetails.nodeId);
  // A response or objection is the usual answer to a filing, so they come first.
  const answersFirst = (template: Template) => (respondingTo && ["response", "objection"].includes(template.kind) ? 0 : 1);
  const filings = all
    .filter((template) => !isLegislation(template.kind) && fitsCase(template))
    .sort((a, b) => answersFirst(a) - answersFirst(b));
  const legislation = caseDetails ? [] : all.filter((template) => isLegislation(template.kind));
  const start: Start = { caseThreadId: caseDetails?.threadId ?? null, respondTo: respondingTo?.postId ?? null };

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6">
      <div>
        <Link href="/drafts" className="text-sm text-muted-foreground hover:text-foreground">
          ← Drafts
        </Link>
        <h1 className="mt-2 font-serif text-3xl font-semibold">New draft</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {caseDetails ? (
            <>
              For <Link href={`/threads/${caseDetails.threadId}`} className="underline">{caseDetails.title}</Link>. The
              court, case and parties are filled in for you.
              {respondingTo && (
                <>
                  {" "}
                  Responding to <strong>{respondingTo.label}</strong> by {respondingTo.author} (post #{respondingTo.postNumber}),
                  which will be quoted at the top.
                </>
              )}
            </>
          ) : (
            "Pick a template. To fill in a Case's details, start from the Case's page instead."
          )}
        </p>
      </div>

      {!filingName && (
        <section className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="mb-3 text-sm">Add your in-game name first, so templates can fill it in.</p>
          <FilingNameForm initial="" />
        </section>
      )}

      <TemplateGroup title="Court filings" templates={filings} start={start} />
      <TemplateGroup title="Legislation" templates={legislation} start={{ caseThreadId: null, respondTo: null }} />

      <form action={createDraft}>
        <button type="submit" className="inline-flex items-center gap-2 text-sm underline">
          <FileText className="size-4" aria-hidden /> Start a blank draft
        </button>
      </form>
    </main>
  );
}

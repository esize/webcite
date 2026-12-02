import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RemovedNotice } from "@/components/content/removed-notice";
import { CitedByList } from "@/components/document/cited-by";
import { loadCitingDocuments } from "@/content/citator";
import { loadThread } from "@/content/documents";

export const metadata: Metadata = { title: "Cited by · Webcite" };

export default async function CitedByPage({ params }: PageProps<"/threads/[threadId]/cited-by">) {
  const { threadId: raw } = await params;
  const threadId = Number(raw);
  if (!Number.isSafeInteger(threadId) || threadId <= 0) notFound();

  const result = await loadThread(threadId);
  if (result.status === "missing") notFound();
  if (result.status === "removed") return <RemovedNotice />;
  const documents = await loadCitingDocuments(threadId, result.thread.title);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
      <Link href={`/threads/${threadId}`} className="text-sm text-muted-foreground hover:underline">
        ← {result.thread.title}
      </Link>
      <h1 className="font-heading text-2xl font-semibold">
        Cited by {documents.length === 1 ? "1 document" : `${documents.length} documents`}
      </h1>
      <CitedByList documents={documents} />
    </main>
  );
}

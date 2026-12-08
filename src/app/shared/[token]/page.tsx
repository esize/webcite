import { CopyPlus, FilePen, LogIn } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { parseBbCode, plainText } from "@/bbcode/parse";
import { segment } from "@/bbcode/segment";
import { Segments } from "@/components/bbcode/render";
import { getViewer } from "@/auth/access";
import { Page, PageHeader } from "@/components/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatTime } from "@/content/describe";
import { getDb } from "@/db/client";
import { copySharedDraft } from "@/drafting/actions";
import { previewImage, toBbCode } from "@/drafting/bbcode";
import { getSharedDraft } from "@/drafting/store";
import { OPEN_GRAPH } from "@/lib/site";

const loadDraft = cache((token: string) => getSharedDraft(getDb(), token));

export async function generateMetadata({ params }: PageProps<"/shared/[token]">): Promise<Metadata> {
  const { token } = await params;
  const draft = await loadDraft(token);
  if (!draft) return { title: "Shared draft" };
  const text = plainText(parseBbCode(toBbCode(draft.content, new Date(), previewImage))).replace(/\s+/g, " ").trim();
  const description = text ? (text.length > 200 ? `${text.slice(0, 199)}…` : text) : "A draft shared on WebCite.";
  return {
    title: draft.title,
    description,
    openGraph: {
      ...OPEN_GRAPH,
      type: "article",
      title: draft.title,
      description,
      url: `/shared/${token}`,
      modifiedTime: draft.updatedAt.toISOString(),
    },
  };
}

/** Opens the Draft for its own Reader, or offers a copy to edit, which needs a login. Navigation stays a link. */
async function DraftActions({ token, ownerId, draftId }: { token: string; ownerId: string; draftId: number }) {
  const viewer = await getViewer();
  if (viewer.status === "reader" && viewer.userId === ownerId) {
    return (
      <Link href={`/drafts/${draftId}`} className={buttonVariants({ variant: "outline" })}>
        <FilePen data-icon="inline-start" />
        Open in editor
      </Link>
    );
  }
  if (viewer.status === "reader") {
    return (
      <form action={copySharedDraft.bind(null, token)}>
        <Button type="submit">
          <CopyPlus data-icon="inline-start" />
          Make a copy to edit
        </Button>
      </form>
    );
  }
  return (
    <Link href={`/login?next=${encodeURIComponent(`/shared/${token}`)}`} className={buttonVariants({ variant: "outline" })}>
      <LogIn data-icon="inline-start" />
      Sign in to make a copy
    </Link>
  );
}

/** A Draft its Reader shared by link, shown as the forum would show it. Anyone with the link can see it (ADR 0007). */
export default async function SharedDraftPage({ params }: PageProps<"/shared/[token]">) {
  const { token } = await params;
  const draft = await loadDraft(token);
  if (!draft) notFound();
  const segments = segment(parseBbCode(toBbCode(draft.content, new Date(), previewImage)));
  return (
    <Page>
      <PageHeader
        title={draft.title}
        description={`A shared draft, last edited ${formatTime(draft.updatedAt)}.`}
        actions={<DraftActions token={token} ownerId={draft.userId} draftId={draft.id} />}
      />
      <article className="bb-content">
        <Segments
          segments={segments}
          context={{
            isAmendmentMaterial: false,
            postUrl: "",
            anchorFor: () => undefined,
            draftImageSrc: (imageId) => `/shared/${token}/images/${imageId}`,
          }}
        />
      </article>
    </Page>
  );
}

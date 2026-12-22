import { Link2Off } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireReader } from "@/auth/access";
import { Page, PageHeader } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getDb } from "@/db/client";
import { getJoinable } from "@/drafting/editors";
import { draftRole } from "@/drafting/store";
import { JoinButton } from "./join-button";

export const metadata: Metadata = { title: "Join draft" };

/** An edit link: a signed-in Reader can join the Draft to edit it with its owner (ADR 0010). */
export default async function JoinDraftPage({ params }: PageProps<"/drafts/join/[token]">) {
  const viewer = await requireReader();
  const { token } = await params;
  const db = getDb();
  const draft = await getJoinable(db, token);
  if (!draft) {
    return (
      <Page>
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Link2Off />
            </EmptyMedia>
            <EmptyTitle>This edit link no longer works</EmptyTitle>
            <EmptyDescription>The owner may have turned it off or made a new one. Ask them for the current link.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/drafts" className={buttonVariants({ variant: "outline" })}>
              Drafts
            </Link>
          </EmptyContent>
        </Empty>
      </Page>
    );
  }
  if (await draftRole(db, viewer.userId, draft.id)) redirect(`/drafts/${draft.id}`);
  return (
    <Page>
      <PageHeader
        title={`Join “${draft.title}”?`}
        description={`${draft.owner.name} invited you to edit this draft with them. You'll see each other's changes as you type. ${draft.owner.name} can remove you at any time.`}
      />
      <JoinButton token={token} />
    </Page>
  );
}

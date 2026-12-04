import { Download } from "lucide-react";
import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { getFilingName } from "@/reader/store";
import { FilingNameForm } from "./filing-name-form";

export const metadata: Metadata = { title: "Settings · Webcite" };

export default async function SettingsPage() {
  const viewer = await requireReader();
  const filingName = await getFilingName(getDb(), viewer.userId);
  return (
    <Page>
      <PageHeader title="Settings" />
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <FilingNameForm initial={filingName ?? ""} />
      </section>
      <section className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-sm text-muted-foreground">
          Only you can see what you save in Webcite. Admins can&apos;t see it either. It is deleted 30 days after you lose access.
        </p>
        <Button variant="outline" size="sm" nativeButton={false} render={<a href="/settings/export" />}>
          <Download data-icon="inline-start" />
          Download a copy
        </Button>
      </section>
    </Page>
  );
}

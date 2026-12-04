import { Download } from "lucide-react";
import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
      <Card>
        <CardContent>
          <FilingNameForm initial={filingName ?? ""} />
        </CardContent>
      </Card>
      <Card render={<section aria-labelledby="your-data" />}>
        <CardHeader>
          <CardTitle render={<h2 id="your-data" />}>Your data</CardTitle>
          <CardDescription>
            Only you can see what you save in Webcite. Admins can&apos;t see it either. It is deleted 30 days after you lose access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" nativeButton={false} render={<a href="/settings/export" />}>
            <Download data-icon="inline-start" />
            Download a copy
          </Button>
        </CardContent>
      </Card>
    </Page>
  );
}

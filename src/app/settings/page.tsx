import { Download } from "lucide-react";
import type { Metadata } from "next";
import { requireReader } from "@/auth/access";
import { getDb } from "@/db/client";
import { getFilingName } from "@/reader/store";
import { FilingNameForm } from "./filing-name-form";

export const metadata: Metadata = { title: "Settings · Webcite" };

export default async function SettingsPage() {
  const viewer = await requireReader();
  const filingName = await getFilingName(getDb(), viewer.userId);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-8 sm:px-6">
      <h1 className="font-serif text-3xl font-semibold">Settings</h1>
      <FilingNameForm initial={filingName ?? ""} />
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Your data</h2>
        <p className="text-sm text-muted-foreground">
          Only you can see what you save in Webcite. Admins can&apos;t see it either. It is deleted 30 days after you lose access.
        </p>
        <a href="/settings/export" className="inline-flex items-center gap-1 text-sm underline">
          <Download className="size-4" aria-hidden /> Download a copy
        </a>
      </section>
    </main>
  );
}

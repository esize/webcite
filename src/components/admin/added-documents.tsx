"use client";

import Link from "next/link";
import { useState } from "react";
import { removeAddedDocument, saveAddedDocument } from "@/admin/added-actions";
import { LISTING_OPTIONS, listingLabel, listingValue } from "@/admin/added-listings";
import { SaveButton } from "@/components/admin/save-button";
import { useAdminAction } from "@/components/admin/use-action";
import { OptionCombobox } from "@/components/option-combobox";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ACT_OF_COUNCIL_LABEL, COURT_GUIDE_LABEL } from "@/content/added";
import type { AddedDocumentRow } from "@/content/added-documents";
import { formatDate, threadUrl } from "@/content/describe";

const EMPTY = { link: "", listing: LISTING_OPTIONS[0].value, label: "" };

function status(row: AddedDocumentRow) {
  if (row.title && !row.hiddenAt) return <Link href={`/threads/${row.threadId}`}>{row.title}</Link>;
  if (row.hiddenAt) return "Hidden or removed on the forum.";
  if (row.unavailableAt) return "The forum didn't return this thread. Check the link.";
  return "Waiting for the next sync.";
}

/** Lets admins add forum threads posted outside the forums WebCite reads, and say where each is listed. */
export function AddedDocuments({ rows }: { rows: AddedDocumentRow[] }) {
  const [form, setForm] = useState(EMPTY);
  const { run, isPending, error } = useAdminAction();
  const isTown = form.listing.startsWith("town:");
  const takesLabel = isTown || !form.listing.startsWith("forum:");

  return (
    <div className="flex flex-col gap-3">
      <Card size="sm" className="px-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const result = await saveAddedDocument({ ...form, label: takesLabel ? form.label : "" });
              if ("ok" in result) setForm(EMPTY);
              return result;
            });
          }}
        >
          <Field>
            <FieldLabel htmlFor="added-link">Forum link</FieldLabel>
            <Input
              id="added-link"
              value={form.link}
              placeholder="https://www.democracycraft.net/threads/example.123/"
              onChange={(event) => setForm({ ...form, link: event.target.value })}
            />
            <FieldDescription>A thread posted outside the forums WebCite reads. Adding one already added changes where it is listed.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="added-listing">List under</FieldLabel>
            <OptionCombobox id="added-listing" options={LISTING_OPTIONS} value={form.listing} onValueChange={(listing) => setForm({ ...form, listing })} />
          </Field>
          {takesLabel && (
            <Field>
              <FieldLabel htmlFor="added-label">Label</FieldLabel>
              <Input
                id="added-label"
                value={form.label}
                maxLength={80}
                placeholder={isTown ? ACT_OF_COUNCIL_LABEL : COURT_GUIDE_LABEL}
                onChange={(event) => setForm({ ...form, label: event.target.value })}
              />
              <FieldDescription>
                {isTown
                  ? `Shown after the Town's name, such as "Building Regulations". Use "${ACT_OF_COUNCIL_LABEL}" for an Act, so its sections are numbered.`
                  : `Optional. Shown in place of "${COURT_GUIDE_LABEL}".`}
              </FieldDescription>
            </Field>
          )}
          {error && <FieldError>{error}</FieldError>}
          <div>
            <SaveButton type="submit" isPending={isPending}>
              Save
            </SaveButton>
          </div>
        </form>
      </Card>

      {rows.length > 0 && (
        <Card className="py-0">
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.threadId} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-medium">{status(row)}</div>
                  <div className="text-sm text-muted-foreground">
                    {listingLabel(row)}
                    {row.label && ` · ${row.label}`} · <a href={threadUrl(row.threadId)}>Thread {row.threadId}</a> · Added by {row.addedByName} on{" "}
                    {formatDate(row.createdAt)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => setForm({ link: threadUrl(row.threadId), listing: listingValue(row), label: row.label ?? "" })}
                  >
                    Change
                  </Button>
                  <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run(() => removeAddedDocument(row.threadId))}>
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

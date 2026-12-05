"use client";

import type { JSONContent } from "@tiptap/core";
import { TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import posthog from "posthog-js";
import { toast } from "sonner";
import { OptionCombobox } from "@/components/option-combobox";
import { DocumentEditor } from "@/components/drafting/document-editor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CARD_TAGS } from "@/drafting/extensions";
import { TEMPLATE_KINDS, type TemplateKind } from "@/drafting/kinds";
import { saveTemplate } from "@/drafting/template-actions";

export type TemplateFormValues = {
  name: string;
  description: string;
  kind: TemplateKind;
  cardTag: string | null;
  forumIds: number[];
  content: JSONContent;
  isActive: boolean;
};

export function TemplateForm({
  templateId,
  initial,
  courts,
}: {
  templateId: number | null;
  initial: TemplateFormValues;
  /** Each court and the forums its Cases are in. */
  courts: { name: string; forumIds: number[] }[];
}) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const set = (change: Partial<TemplateFormValues>) => setValues((current) => ({ ...current, ...change }));
  const hasCourt = (forumIds: number[]) => forumIds.every((forumId) => values.forumIds.includes(forumId));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await saveTemplate(templateId, JSON.stringify(values));
          setError(result?.error ?? null);
          if (!result?.error) {
            posthog.capture("template_saved", {
              template_action: templateId === null ? "created" : "updated",
              template_kind: values.kind,
              is_active: values.isActive,
            });
            toast.success("Saved");
          }
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="template-name">Name</FieldLabel>
          <Input id="template-name" required maxLength={100} value={values.name} onChange={(event) => set({ name: event.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="template-kind">Kind</FieldLabel>
          <OptionCombobox
            id="template-kind"
            className="w-full"
            value={values.kind}
            onValueChange={(kind) => set({ kind: kind as TemplateKind })}
            options={Object.entries(TEMPLATE_KINDS).map(([value, label]) => ({ value, label }))}
          />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel htmlFor="template-description">Description</FieldLabel>
          <Input
            id="template-description"
            maxLength={300}
            value={values.description}
            onChange={(event) => set({ description: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="template-card">Court card</FieldLabel>
          <OptionCombobox
            id="template-card"
            className="w-full"
            value={values.cardTag ?? ""}
            onValueChange={(tag) => set({ cardTag: tag || null })}
            options={[{ value: "", label: "None" }, ...CARD_TAGS.map((tag) => ({ value: tag, label: `[${tag}]` }))]}
          />
        </Field>
        <FieldSet className="gap-2">
          <FieldLegend variant="label" className="mb-0">
            Offered on Cases in
          </FieldLegend>
          {courts.map((court) => {
            const id = `template-court-${court.forumIds.join("-")}`;
            return (
              <Field key={court.name} orientation="horizontal">
                <Checkbox
                  id={id}
                  checked={values.forumIds.length > 0 && hasCourt(court.forumIds)}
                  onCheckedChange={(checked) =>
                    set({
                      forumIds: checked
                        ? [...new Set([...values.forumIds, ...court.forumIds])]
                        : values.forumIds.filter((forumId) => !court.forumIds.includes(forumId)),
                    })
                  }
                />
                <FieldLabel htmlFor={id} className="font-normal">
                  {court.name}
                </FieldLabel>
              </Field>
            );
          })}
          <FieldDescription className="text-xs">None ticked means every court.</FieldDescription>
        </FieldSet>
        <FieldSet className="gap-2">
          <Field orientation="horizontal">
            <Checkbox id="template-active" checked={values.isActive} onCheckedChange={(checked) => set({ isActive: checked })} />
            <FieldLabel htmlFor="template-active" className="font-normal">
              Offered to readers
            </FieldLabel>
          </Field>
          {initial.isActive && !values.isActive && (
            <Alert role="note">
              <TriangleAlert />
              <AlertDescription className="text-xs">
                Once saved, this template is archived: readers can no longer start drafts from it. Drafts already started keep working.
              </AlertDescription>
            </Alert>
          )}
        </FieldSet>
      </div>

      <DocumentEditor
        initialContent={initial.content}
        content={values.content}
        onChange={(content) => set({ content })}
        mode="template"
        kind={values.kind}
      />

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner role="presentation" aria-hidden data-icon="inline-start" />}
          Save template
        </Button>
        {error ? (
          <FieldError>{error}</FieldError>
        ) : (
          <p className="text-xs text-muted-foreground">Saving never changes drafts already started from this template.</p>
        )}
      </div>
    </form>
  );
}

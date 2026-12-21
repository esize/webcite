import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { draftSchema } from "./extensions";
import { upgradeFields } from "./fields";
import { STARTER_TEMPLATES, TOWN_TEMPLATES } from "./starter-templates";
import { decodeDraft, encodeDraft } from "./ydoc";

const normal = (content: JSONContent) => draftSchema().nodeFromJSON(content).toJSON() as JSONContent;

const AMENDMENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "amendment",
      attrs: { title: "Sample Act", url: "https://example.test/threads/1", label: "Section 2", threadId: 1, later: [{ title: "Later Act", url: "https://example.test/threads/2" }] },
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "kept " },
            { type: "text", text: "removed", marks: [{ type: "change", attrs: { kind: "removed" } }] },
            { type: "text", text: "added", marks: [{ type: "change", attrs: { kind: "added" } }, { type: "bold" }] },
          ],
        },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "Exhibit" }] },
    { type: "draftImage", attrs: { imageId: 7 } },
  ],
};

describe("the shared document of a Draft", () => {
  const templates = [...STARTER_TEMPLATES, ...TOWN_TEMPLATES];

  it.each(templates.map((template) => [template.name, template.content] as const))("keeps %s exactly", (_name, content) => {
    const upgraded = upgradeFields(content);
    const draft = decodeDraft(encodeDraft("Motion", upgraded));
    expect(normal(draft.content)).toEqual(normal(upgraded));
    expect(draft.title).toBe("Motion");
  });

  it("keeps amendments, changes and images", () => {
    expect(normal(decodeDraft(encodeDraft("Bill", AMENDMENT)).content)).toEqual(normal(AMENDMENT));
  });
});

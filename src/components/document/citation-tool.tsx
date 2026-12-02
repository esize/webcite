"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCitation, type PassageInfo, passageCitation } from "@/content/citations";
import { savedActions } from "@/lib/saved";
import { type CitationSet, CitePanel } from "./cite-panel";

/** Compact passage details: post ID, post number, label and whether it is in the first post. */
export type PassageMap = Record<string, [number, number, string | null, 0 | 1]>;

function toInfo([postId, postNumber, label, isFirst]: PassageMap[string]): PassageInfo {
  return { postId, postNumber, label, isFirstPost: isFirst === 1 };
}

/**
 * Shows a citation for the document, or for a passage once one is clicked.
 * Clicking a passage also puts it in the address bar, so the link can be shared.
 */
export function CitationTool({
  threadId,
  title,
  isCourt,
  document: documentCitation,
  passages,
  hrefBase,
  warning,
}: {
  threadId: number;
  title: string;
  isCourt: boolean;
  document: CitationSet;
  passages: PassageMap;
  /** Webcite address for saved citations, such as a version page. */
  hrefBase: string;
  warning?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    // One passage at a time: selecting clears any other, and an empty ID clears all.
    const select = (id: string | null) => {
      document.querySelectorAll("[data-selected-passage]").forEach((element) => element.removeAttribute("data-selected-passage"));
      if (id) document.getElementById(id)?.setAttribute("data-selected-passage", "");
      setSelected(id);
    };
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (passages[id]) select(id);
    };
    fromHash();

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("a, button, summary, input, textarea, select, label")) return;
      const passage = target.closest<HTMLElement>(".bb-passage[id]");
      if (!passage || !passages[passage.id]) return;
      if (window.getSelection()?.toString()) return;
      // Clicking the selected passage again goes back to citing the whole document.
      if (passage.hasAttribute("data-selected-passage")) {
        select(null);
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return;
      }
      select(passage.id);
      window.history.replaceState(null, "", `#${passage.id}`);
    };
    document.addEventListener("click", onClick);
    // Links within the page, such as a cited section of this document, select their passage.
    window.addEventListener("hashchange", fromHash);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", fromHash);
    };
  }, [passages]);

  const info = selected ? passages[selected] : undefined;
  const target = info ? passageCitation(title, isCourt, toInfo(info)) : null;
  const citations = { ...(target ? formatCitation(target) : documentCitation), warning };
  const href = selected ? `${hrefBase}#${selected}` : hrefBase;

  return (
    <div className="flex flex-col gap-2">
      <CitePanel
        citations={citations}
        title={target ? "Cite this passage" : "Cite this document"}
        hint={target ? undefined : "Click any passage to cite it instead."}
        onSave={() => savedActions.saveCitation({ threadId, title, citation: citations, href })}
      />
      {target && (
        <Button variant="ghost" size="sm" onClick={() => {
          document.querySelectorAll("[data-selected-passage]").forEach((element) => element.removeAttribute("data-selected-passage"));
          setSelected(null);
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        }}>
          <X data-icon="inline-start" />
          Cite the whole document instead
        </Button>
      )}
    </div>
  );
}

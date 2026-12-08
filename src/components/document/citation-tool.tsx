"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { type CitationTarget, formatCitation, type PassageInfo, passageCitation, postCitation } from "@/content/citations";
import { saveCitation } from "@/reader/actions";
import { CitePanel } from "./cite-panel";

/** Compact passage details: post ID, post number, label and whether it is in the first post. */
export type PassageMap = Record<string, [number, number, string | null, 0 | 1]>;

function toInfo([postId, postNumber, label, isFirst]: PassageMap[string]): PassageInfo {
  return { postId, postNumber, label, isFirstPost: isFirst === 1 };
}

const SELECTED = ["data-selected-passage", "data-selected-post"];
const POST_ANCHOR = /^post-(\d+)$/;

/**
 * Shows a citation for the document, for a passage once one is clicked, or
 * for a whole post, such as a filing, once its link is followed. The choice
 * is also put in the address bar, so the link can be shared. An Act with
 * Short Titles can be cited by any of them.
 */
export function CitationTool({
  threadId,
  title,
  isCourt,
  document: documentTarget,
  shortTitles = [],
  passages,
  postNumbers = {},
  hrefBase,
  warning,
}: {
  threadId: number;
  title: string;
  isCourt: boolean;
  document: CitationTarget;
  /** Other names the document may be cited by. */
  shortTitles?: string[];
  passages: PassageMap;
  /** Post number of each post, by post ID, so a whole post can be cited. */
  postNumbers?: Record<number, number>;
  /** WebCite address for saved citations, such as a version page. */
  hrefBase: string;
  warning?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [chosenName, setChosenName] = useState<string | null>(null);
  const citeAs = chosenName && shortTitles.includes(chosenName) ? chosenName : title;

  useEffect(() => {
    // One passage or post at a time: selecting clears any other, and an empty ID clears all.
    const select = (id: string | null) => {
      for (const attribute of SELECTED) {
        document.querySelectorAll(`[${attribute}]`).forEach((element) => element.removeAttribute(attribute));
      }
      if (id) document.getElementById(id)?.setAttribute(POST_ANCHOR.test(id) ? "data-selected-post" : "data-selected-passage", "");
      setSelected(id);
    };
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      const post = POST_ANCHOR.exec(id);
      if (passages[id] || (post && postNumbers[Number(post[1])])) select(id);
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
  }, [passages, postNumbers]);

  const info = selected ? passages[selected] : undefined;
  const postId = Number(POST_ANCHOR.exec(selected ?? "")?.[1]);
  const target = info
    ? passageCitation(citeAs, isCourt, toInfo(info))
    : postNumbers[postId]
      ? postCitation(citeAs, postId, postNumbers[postId])
      : null;
  const heading = info ? "Cite this passage" : target ? (isCourt ? "Cite this filing" : "Cite this post") : "Cite this document";
  const citations = { ...formatCitation(target ?? { ...documentTarget, title: citeAs }), warning };
  const href = selected ? `${hrefBase}#${selected}` : hrefBase;

  return (
    <div className="flex flex-col gap-2">
      <CitePanel
        citations={citations}
        title={heading}
        hint={target ? undefined : "Click any passage to cite it instead."}
        citeAs={
          shortTitles.length > 0 && (
            <>
              <p id="cite-as" className="mt-3 text-xs text-muted-foreground">
                Cite as
              </p>
              <ToggleGroup
                aria-labelledby="cite-as"
                variant="outline"
                size="sm"
                spacing={0}
                orientation="vertical"
                className="mt-1 w-full"
                value={[citeAs]}
                onValueChange={(values: string[]) => values[0] && setChosenName(values[0])}
              >
                {[title, ...shortTitles].map((name) => (
                  <ToggleGroupItem key={name} value={name} className="h-auto min-h-7 justify-start py-1 text-left whitespace-normal">
                    {name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          )
        }
        onSave={() =>
          saveCitation({
            threadId,
            citation: { bbcode: citations.bbcode, plain: citations.plain, markdown: citations.markdown },
            href,
          })
        }
      />
      {target && (
        <Button variant="ghost" size="sm" onClick={() => {
          for (const attribute of SELECTED) {
            document.querySelectorAll(`[${attribute}]`).forEach((element) => element.removeAttribute(attribute));
          }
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

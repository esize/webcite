"use client";

import { Download, FileText } from "lucide-react";
import { useState } from "react";
import { Hint } from "@/components/hint";
import { Button, buttonVariants } from "@/components/ui/button";
import { MediaOverlay } from "./media-overlay";
import { PdfViewer } from "./pdf-viewer";

/** A PDF attachment that opens over the page instead of downloading. It is shown from the forum; Webcite keeps no copy. */
export function PdfAttachment({ attachmentId, filename, forumUrl }: { attachmentId: number; filename: string; forumUrl: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const viewUrl = `/attachments/${attachmentId}/view`;
  return (
    <MediaOverlay
      open={isOpen}
      onOpenChange={setIsOpen}
      title={filename}
      originalHref={viewUrl}
      trigger={<Button variant="outline" size="sm" className="max-w-full" />}
      triggerContent={
        <>
          <FileText data-icon="inline-start" />
          {filename}
        </>
      }
      actions={
        <Hint label="Download from the forum" side="bottom">
          <a
            href={forumUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download from the forum"
            className={buttonVariants({ variant: "ghost", size: "icon", className: "text-white hover:bg-white/15 hover:text-white" })}
          >
            <Download />
          </a>
        </Hint>
      }
    >
      {isOpen && <PdfViewer url={viewUrl} />}
    </MediaOverlay>
  );
}

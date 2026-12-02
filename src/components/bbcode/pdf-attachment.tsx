"use client";

import { Download, ExternalLink, FileText } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const linkButton = buttonVariants({ variant: "outline", size: "sm" });

/** A PDF attachment that opens in a viewer on the page instead of downloading. */
export function PdfAttachment({ attachmentId, filename, forumUrl }: { attachmentId: number; filename: string; forumUrl: string }) {
  const viewUrl = `/attachments/${attachmentId}/view`;
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" className="max-w-full" />}>
        <FileText data-icon="inline-start" />
        {filename}
      </DialogTrigger>
      <DialogContent className="flex h-[90svh] w-[min(64rem,calc(100%-2rem))] max-w-none flex-col sm:max-w-none">
        <DialogHeader>
          <DialogTitle className="pr-8 break-all">{filename}</DialogTitle>
          <DialogDescription>Shown from the forum. Webcite keeps no copy.</DialogDescription>
        </DialogHeader>
        <iframe src={viewUrl} title={filename} className="min-h-0 w-full flex-1 rounded-md border bg-white" />
        <DialogFooter>
          {/* Real links, styled as buttons, so they are announced as links. */}
          <a href={viewUrl} target="_blank" rel="noopener noreferrer" className={linkButton}>
            <ExternalLink data-icon="inline-start" />
            Open in a new tab
          </a>
          <a href={forumUrl} target="_blank" rel="noopener noreferrer" className={linkButton}>
            <Download data-icon="inline-start" />
            Download from the forum
          </a>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

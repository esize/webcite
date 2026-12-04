import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

const WIDTHS = {
  /** List and form pages: Drafts, Saved, Settings, Templates, the draft editor. */
  narrow: "max-w-4xl",
  /** Pages with a side panel: Browse, Search, documents. */
  wide: "max-w-7xl",
} as const;

/** The main area of a page, at one of the site's two widths. */
export function Page({
  width = "narrow",
  className,
  children,
}: {
  width?: keyof typeof WIDTHS;
  className?: string;
  children: ReactNode;
}) {
  return <main className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-8 sm:px-6", WIDTHS[width], className)}>{children}</main>;
}

/** A link back to the page above this one, such as Drafts from a draft. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2 self-start text-muted-foreground"
      nativeButton={false}
      render={<Link href={href} />}
    >
      <ArrowLeft data-icon="inline-start" />
      {children}
    </Button>
  );
}

/** A page's title, with an optional back link, description and actions on the right. */
export function PageHeader({
  title,
  description,
  back,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-2">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl font-semibold">{title}</h1>
          {description && <div className="mt-2 text-sm text-muted-foreground">{description}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

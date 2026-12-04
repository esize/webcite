import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** A titled card in a document's side column. */
export function Panel({
  id,
  title,
  className,
  contentClassName,
  children,
}: {
  id?: string;
  title: ReactNode;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <Card render={<section id={id} aria-labelledby={headingId} />} className={cn("min-w-0 scroll-mt-24 gap-2", className)}>
      <CardHeader>
        <CardTitle render={<h2 id={headingId} />}>{title}</CardTitle>
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  );
}

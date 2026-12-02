"use client";

import { ImageIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Loads outside images only when asked, so visitors' IP addresses stay private. */
export function ExternalImage({ src }: { src: string }) {
  const [isShown, setIsShown] = useState(false);
  const host = new URL(src).hostname;

  if (!isShown) {
    return (
      <Button variant="outline" size="sm" onClick={() => setIsShown(true)}>
        <ImageIcon data-icon="inline-start" />
        Load image from {host}
      </Button>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- outside images are not optimized
    <img src={src} alt={`Image from ${host}`} referrerPolicy="no-referrer" className="bb-image" />
  );
}

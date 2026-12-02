"use client";

import { ImageIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LightboxImage } from "./image-lightbox";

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

  return <LightboxImage src={src} alt={`Image from ${host}`} />;
}

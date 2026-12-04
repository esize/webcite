"use client";

import { useState } from "react";
import { MediaOverlay } from "./media-overlay";

/** An image in a post that opens over the page. Clicking it there switches between fitted and full size. */
export function LightboxImage({ src, alt }: { src: string; alt: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <MediaOverlay
      open={isOpen}
      onOpenChange={setIsOpen}
      title={alt}
      originalHref={src}
      trigger={<button type="button" className="block max-w-full cursor-zoom-in rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Enlarge: ${alt}`} />}
      triggerContent={
        // eslint-disable-next-line @next/next/no-img-element -- forum images are not optimized
        <img src={src} alt={alt} className="bb-image" loading="lazy" referrerPolicy="no-referrer" />
      }
    >
      {/* A fresh view each time it opens, so it starts fitted. */}
      {isOpen && <FittedImage src={src} alt={alt} />}
    </MediaOverlay>
  );
}

function FittedImage({ src, alt }: { src: string; alt: string }) {
  const [isFull, setIsFull] = useState(false);
  // Only images larger than the screen have a full size worth switching to.
  const [canEnlarge, setCanEnlarge] = useState(false);
  return (
    <div data-backdrop className="flex min-h-0 flex-1 overflow-auto p-4 pt-0">
      <button
        type="button"
        className={`m-auto shrink-0 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-white/50 ${
          canEnlarge ? (isFull ? "cursor-zoom-out" : "cursor-zoom-in") : "cursor-default"
        } ${isFull ? "" : "max-w-full"}`}
        aria-label={isFull ? "Fit to the screen" : "Show at full size"}
        aria-pressed={isFull}
        disabled={!canEnlarge}
        onClick={() => setIsFull(!isFull)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- forum images are not optimized */}
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className={isFull ? "max-w-none" : "max-h-[calc(100svh-5rem)] max-w-full object-contain"}
          onLoad={(event) => {
            const image = event.currentTarget;
            setCanEnlarge(image.naturalWidth > image.clientWidth + 1 || image.naturalHeight > image.clientHeight + 1);
          }}
        />
      </button>
    </div>
  );
}

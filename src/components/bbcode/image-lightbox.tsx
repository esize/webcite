"use client";

import { ExternalLink, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const MIN = 1;
const MAX = 8;
const STEP = 1.5;
const clamp = (value: number) => Math.min(MAX, Math.max(MIN, value));

/** An image in a post that opens in a lightbox, where it can be zoomed and dragged. */
export function LightboxImage({ src, alt }: { src: string; alt: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger
        render={<button type="button" className="block max-w-full cursor-zoom-in" aria-label={`Enlarge: ${alt}`} />}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- forum images are not optimized */}
        <img src={src} alt={alt} className="bb-image" loading="lazy" referrerPolicy="no-referrer" />
      </DialogTrigger>
      <DialogContent className="flex h-[95svh] w-[calc(100%-1rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        <DialogDescription className="sr-only">Zoom with the buttons, the mouse wheel or + and −, and drag to move.</DialogDescription>
        {/* A fresh viewer each time it opens, so it starts unzoomed. */}
        {isOpen && <ZoomableImage src={src} alt={alt} />}
      </DialogContent>
    </Dialog>
  );
}

function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const zoomTo = (next: number) => {
    const value = clamp(next);
    setScale(value);
    if (value === MIN) setOffset({ x: 0, y: 0 });
  };

  // The wheel zooms the image instead of scrolling the page; React's wheel handler can't prevent scrolling.
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setScale((current) => {
        const value = clamp(current * (event.deltaY < 0 ? 1.15 : 1 / 1.15));
        if (value === MIN) setOffset({ x: 0, y: 0 });
        return value;
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (scale === MIN) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, startX: offset.x, startY: offset.y };
    setIsDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    setOffset({ x: start.startX + event.clientX - start.x, y: start.startY + event.clientY - start.y });
  };
  const endDrag = () => {
    drag.current = null;
    setIsDragging(false);
  };

  return (
    <>
      <div
        ref={area}
        role="presentation"
        className={`relative min-h-0 flex-1 touch-none overflow-hidden bg-black/90 ${scale > MIN ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => zoomTo(scale > MIN ? MIN : 2.5)}
        onKeyDown={(event) => {
          if (event.key === "+" || event.key === "=") zoomTo(scale * STEP);
          if (event.key === "-") zoomTo(scale / STEP);
          if (event.key === "0") zoomTo(MIN);
        }}
        tabIndex={-1}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- forum images are not optimized */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          className="size-full object-contain select-none"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: isDragging ? "none" : "transform 120ms ease-out",
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5 border-t bg-popover p-2">
        <Button variant="outline" size="icon-sm" aria-label="Zoom out" disabled={scale === MIN} onClick={() => zoomTo(scale / STEP)}>
          <ZoomOut />
        </Button>
        <span className="w-14 text-center text-xs tabular-nums" aria-live="polite">
          {Math.round(scale * 100)}%
        </span>
        <Button variant="outline" size="icon-sm" aria-label="Zoom in" disabled={scale === MAX} onClick={() => zoomTo(scale * STEP)}>
          <ZoomIn />
        </Button>
        <Button variant="outline" size="sm" disabled={scale === MIN} onClick={() => zoomTo(MIN)}>
          <Maximize data-icon="inline-start" />
          Fit
        </Button>
        <a href={src} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ExternalLink data-icon="inline-start" />
          Open original
        </a>
      </div>
    </>
  );
}

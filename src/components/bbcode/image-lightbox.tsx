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
        <DialogDescription className="sr-only">
          Zoom with the buttons, the mouse wheel, + and −, or two fingers, and drag to move.
        </DialogDescription>
        {/* A fresh viewer each time it opens, so it starts unzoomed. */}
        {isOpen && <ZoomableImage src={src} alt={alt} />}
      </DialogContent>
    </Dialog>
  );
}

type View = { scale: number; x: number; y: number };
const FIT: View = { scale: MIN, x: 0, y: 0 };
/** A click zooms this far in, on the spot clicked. */
const CLICK_ZOOM = 2.5;
/** Moving further than this between press and release is a drag, not a click. */
const CLICK_SLOP = 5;

/**
 * Zooms to `next`, keeping the image under `point` (relative to the viewer's
 * centre) in place, so zooming goes toward the pointer or the fingers.
 */
function zoomAt(view: View, next: number, point = { x: 0, y: 0 }): View {
  const scale = clamp(next);
  if (scale === MIN) return FIT;
  const ratio = scale / view.scale;
  return { scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}

function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [view, setView] = useState<View>(FIT);
  const [isDragging, setIsDragging] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  // Fingers or the mouse on the image, by pointer ID: one drags or clicks, two pinch to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const pinch = useRef<{ distance: number; view: View; middle: { x: number; y: number } } | null>(null);
  const press = useRef<{ x: number; y: number; isClick: boolean } | null>(null);

  /** A screen point relative to the centre of the viewer. */
  const fromCentre = (x: number, y: number) => {
    const box = area.current!.getBoundingClientRect();
    return { x: x - (box.left + box.width / 2), y: y - (box.top + box.height / 2) };
  };
  const zoomTo = (next: number) => setView((current) => zoomAt(current, next));

  // The wheel zooms toward the pointer instead of scrolling the page; React's wheel handler can't prevent scrolling.
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = fromCentre(event.clientX, event.clientY);
      setView((current) => zoomAt(current, current.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15), point));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const fingers = () => [...pointers.current.values()];
  const startDrag = (x: number, y: number) => {
    drag.current = { x, y, startX: view.x, startY: view.y };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      press.current = { x: event.clientX, y: event.clientY, isClick: true };
      if (view.scale > MIN) startDrag(event.clientX, event.clientY);
      return;
    }
    // A second finger starts a pinch, which is never a click.
    const [a, b] = fingers();
    press.current = null;
    drag.current = null;
    pinch.current = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      view,
      middle: fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2),
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > CLICK_SLOP) {
      press.current.isClick = false;
    }
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = fingers();
      const start = pinch.current;
      setIsDragging(true);
      setView(zoomAt(start.view, start.view.scale * ((Math.hypot(a.x - b.x, a.y - b.y) || 1) / start.distance), start.middle));
      return;
    }
    const start = drag.current;
    if (!start) return;
    setIsDragging(true);
    setView((current) => ({ ...current, x: start.startX + event.clientX - start.x, y: start.startY + event.clientY - start.y }));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const wasClick = pointers.current.size === 1 && press.current?.isClick;
    endPointer(event);
    if (!wasClick) return;
    // A click zooms in on the spot clicked, and a click while zoomed fits the image again.
    setView((current) =>
      current.scale > MIN ? FIT : zoomAt(current, CLICK_ZOOM, fromCentre(event.clientX, event.clientY)),
    );
  };

  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) press.current = null;
    // Lifting one finger after a pinch carries on as a drag with the other.
    const [remaining] = fingers();
    if (remaining && view.scale > MIN) startDrag(remaining.x, remaining.y);
    else drag.current = null;
    setIsDragging(false);
  };

  const { scale } = view;
  return (
    <>
      <div
        ref={area}
        role="presentation"
        className={`relative min-h-0 flex-1 touch-none overflow-hidden bg-black/90 ${
          isDragging ? "cursor-grabbing" : scale > MIN ? "cursor-zoom-out" : "cursor-zoom-in"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endPointer}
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
            transform: `translate(${view.x}px, ${view.y}px) scale(${scale})`,
            // No easing while a finger or the mouse moves the image, so it follows exactly.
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

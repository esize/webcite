"use client";

import { Minus, MoveHorizontal, Plus } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type PdfJs = typeof import("pdfjs-dist");

let loadingPdfJs: Promise<PdfJs> | undefined;
/** PDF.js and its worker load the first time a PDF is opened. */
const loadPdfJs = () => (loadingPdfJs ??= import("pdfjs-dist/webpack.mjs"));

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;
const PADDING = 32;

type Loaded = { pdfjs: PdfJs; doc: PDFDocumentProxy; firstWidth: number; firstHeight: number };
type State = { status: "loading" } | { status: "error"; message: string } | ({ status: "ready" } & Loaded);

function errorMessage(error: unknown): string {
  const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
  if (status === 413) return "This file is too large to show here. Open it on the forum.";
  if (status === 415) return "This file isn't a PDF. Open it on the forum.";
  return "This file couldn't be shown here. Try again, or open it on the forum.";
}

/** Draws every page of a PDF on the page, with selectable text and zoom. */
export function PdfViewer({ url }: { url: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  // Null fits the page to the viewer's width.
  const [zoom, setZoom] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isCurrent = true;
    let destroy: (() => void) | undefined;
    (async () => {
      const pdfjs = await loadPdfJs();
      const task = pdfjs.getDocument({ url });
      destroy = () => void task.destroy();
      const doc = await task.promise;
      const first = (await doc.getPage(1)).getViewport({ scale: pdfjs.PixelsPerInch.PDF_TO_CSS_UNITS });
      if (isCurrent) setState({ status: "ready", pdfjs, doc, firstWidth: first.width, firstHeight: first.height });
    })().catch((error: unknown) => {
      if (isCurrent) setState({ status: "error", message: errorMessage(error) });
    });
    return () => {
      isCurrent = false;
      destroy?.();
    };
  }, [url]);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fitZoom = state.status === "ready" && width ? Math.max(MIN_ZOOM, (width - PADDING) / state.firstWidth) : 1;
  const current = zoom ?? fitZoom;
  const changeZoom = (factor: number) => setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor)));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1.5 text-sm" role="toolbar" aria-label="Zoom">
        <Button size="icon-sm" variant="outline" aria-label="Zoom out" disabled={current <= MIN_ZOOM} onClick={() => changeZoom(1 / ZOOM_STEP)}>
          <Minus />
        </Button>
        <span className="w-14 text-center tabular-nums" aria-live="polite">
          {Math.round(current * 100)}%
        </span>
        <Button size="icon-sm" variant="outline" aria-label="Zoom in" disabled={current >= MAX_ZOOM} onClick={() => changeZoom(ZOOM_STEP)}>
          <Plus />
        </Button>
        <Button size="sm" variant="ghost" aria-pressed={zoom === null} onClick={() => setZoom(null)}>
          <MoveHorizontal data-icon="inline-start" />
          Fit width
        </Button>
        {state.status === "ready" && (
          <span className="ml-auto text-muted-foreground">
            {state.doc.numPages === 1 ? "1 page" : `${state.doc.numPages} pages`}
          </span>
        )}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-md border bg-muted" tabIndex={0} aria-label="PDF pages">
        {state.status === "loading" && <p className="p-4 text-sm text-muted-foreground">Loading the PDF from the forum…</p>}
        {state.status === "error" && (
          <p role="alert" className="p-4 text-sm">
            {state.message}
          </p>
        )}
        {state.status === "ready" && (
          <div className="flex w-max min-w-full flex-col items-center gap-4 p-4">
            {Array.from({ length: state.doc.numPages }, (_, index) => (
              <PdfPage key={index} loaded={state} number={index + 1} zoom={current} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One page: drawn on a canvas, with an invisible text layer on top for selecting text, once it scrolls near. */
function PdfPage({ loaded, number, zoom }: { loaded: Loaded; number: number; zoom: number }) {
  const { pdfjs, doc } = loaded;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [page, setPage] = useState<PDFPageProxy | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setIsNear(true);
      observer.disconnect();
    }, { rootMargin: "1000px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isNear) return;
    let isCurrent = true;
    doc.getPage(number).then((loadedPage) => isCurrent && setPage(loadedPage), () => undefined);
    return () => {
      isCurrent = false;
    };
  }, [doc, number, isNear]);

  const scale = zoom * pdfjs.PixelsPerInch.PDF_TO_CSS_UNITS;
  const viewport = page?.getViewport({ scale });
  const width = viewport?.width ?? loaded.firstWidth * zoom;
  const height = viewport?.height ?? loaded.firstHeight * zoom;

  useEffect(() => {
    if (!page || !canvas.current || !textLayer.current) return;
    const pageViewport = page.getViewport({ scale });
    const ratio = window.devicePixelRatio || 1;
    const target = canvas.current;
    target.width = Math.floor(pageViewport.width * ratio);
    target.height = Math.floor(pageViewport.height * ratio);
    const render = page.render({
      canvas: target,
      viewport: pageViewport,
      transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
    });
    textLayer.current.replaceChildren();
    const text = new pdfjs.TextLayer({
      textContentSource: page.streamTextContent(),
      container: textLayer.current,
      viewport: pageViewport,
    });
    render.promise.then(() => text.render()).catch(() => undefined);
    return () => {
      render.cancel();
      text.cancel();
    };
  }, [pdfjs, page, scale]);

  return (
    <div
      ref={box}
      className="pdf-page relative shrink-0 bg-white shadow-sm"
      style={{ width, height, "--scale-factor": scale } as CSSProperties}
      role="group"
      aria-label={`Page ${number} of ${doc.numPages}`}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      <div ref={textLayer} className="textLayer" />
    </div>
  );
}

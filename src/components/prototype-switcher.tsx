"use client";

// PROTOTYPE: switches between UI variants. Delete when a variant is chosen.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

export type PrototypeVariant = { key: string; name: string };

export function PrototypeSwitcher({ variants }: { variants: PrototypeVariant[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = params.get("variant") ?? variants[0].key;
  const index = Math.max(0, variants.findIndex((variant) => variant.key === current));

  const go = (step: number) => {
    const next = variants[(index + step + variants.length) % variants.length];
    const search = new URLSearchParams(params);
    search.set("variant", next.key);
    router.replace(`${pathname}?${search}${window.location.hash}`, { scroll: false });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (process.env.NODE_ENV === "production") return null;

  const variant = variants[index];
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-zinc-950 px-2 py-1.5 text-sm text-white shadow-2xl ring-1 ring-white/20">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant" className="rounded-full p-1 hover:bg-white/15">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-56 text-center font-medium">
        Prototype {variant.key}: {variant.name}
        <span className="ml-2 text-xs text-white/60">← →</span>
      </span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant" className="rounded-full p-1 hover:bg-white/15">
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

"use client";

import { Moon, Sun } from "lucide-react";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";

const YEAR_SECONDS = 365 * 24 * 60 * 60;

function isDark(root: HTMLElement) {
  if (root.classList.contains("dark")) return true;
  if (root.classList.contains("light")) return false;
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = isDark(root) ? "light" : "dark";
    root.classList.remove("light", "dark");
    root.classList.add(next);
    document.cookie = `theme=${next}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
  };

  return (
    <Hint label="Light or dark" side="bottom">
      <Button variant="ghost" size="icon-lg" onClick={toggle} aria-label="Switch light and dark mode">
        <Sun className="dark:hidden" />
        <Moon className="hidden dark:block" />
      </Button>
    </Hint>
  );
}

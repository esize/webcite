import Link from "next/link";
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Webcite",
  description: "An unofficial, private reference for DemocracyCraft law.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Sets the theme before the page appears, following the device setting.
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable)} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-svh bg-background text-foreground">
        <header className="border-b">
          <div className="mx-auto flex max-w-4xl items-center gap-4 px-6 py-3">
            <Link href="/" className="font-semibold">
              Webcite
            </Link>
            <Badge variant="outline">Unofficial</Badge>
            <nav className="ml-auto flex items-center gap-4 text-sm">
              <Link href="/browse" className="underline-offset-4 hover:underline">
                Browse
              </Link>
            </nav>
            <ThemeToggle />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}

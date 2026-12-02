import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // A saved choice overrides the device setting, which CSS follows otherwise.
  const saved = (await cookies()).get("theme")?.value;
  const theme = saved === "dark" || saved === "light" ? saved : undefined;

  return (
    <html lang="en" className={cn("font-sans", geist.variable, theme)}>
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

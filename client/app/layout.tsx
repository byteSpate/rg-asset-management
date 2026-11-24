import type { Metadata, Viewport } from "next";
import { Archivo, Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import "./motion.css";
import { cn } from "@/lib/utils";
import { SessionProvider } from "@/lib/auth/session-context";
import { QueryProvider } from "@/lib/query/query-provider";
import { Toaster } from "@/components/ui/sonner";

// Sunrise type (direction contract). Archivo at a semi-expanded width echoes the
// wide caps of GROUP in Rising's logo; Atkinson Hyperlegible Next was drawn for
// legibility, which matters for non-technical staff reading under warehouse glare;
// its mono sibling sets reference numbers (REQ-2026-0001, RG-AST-00001).
const archivo = Archivo({ subsets: ["latin"], variable: "--font-heading", axes: ["wdth"] });
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-sans" });
const atkinsonMono = Atkinson_Hyperlegible_Mono({ subsets: ["latin"], variable: "--font-mono" });

// Neither Atkinson nor Archivo carries Bengali glyphs, so without a real face the
// browser falls back to whatever the OS has (Nirmala UI, Bangla MN, ...) —
// three typefaces with three metrics. next/font/google self-hosts this at
// build time, so it's a local font file, not a runtime request.
const notoBengali = Noto_Sans_Bengali({
  subsets: ["bengali"],
  variable: "--font-bengali",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Rising Group Assets",
  description: "Asset management for Rising Group",
};

// Must be its own export — Next.js 16 ignores `viewport` keys nested inside
// `metadata`, silently, so the mobile layouts below would never engage.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={cn("h-full", "antialiased", "font-sans", atkinson.variable, atkinsonMono.variable, archivo.variable, notoBengali.variable)}
    >
      {/* suppressHydrationWarning sits on <body> and nowhere else, and it is
          not covering for a render bug of ours. Browser extensions mutate
          <body> before React hydrates — Grammarly writes
          `data-gr-ext-installed` and `data-new-gr-c-s-check-loaded`, password
          managers write their own — and React then reports attributes it
          never put there. The flag is one level deep: it silences the
          mismatch on this element's own attributes only, so a genuine
          mismatch anywhere inside the tree is still reported. */}
      <body suppressHydrationWarning className="min-h-full flex flex-col"><QueryProvider><SessionProvider>{children}</SessionProvider></QueryProvider><Toaster theme="light" position="top-center" closeButton /></body>
    </html>
  );
}

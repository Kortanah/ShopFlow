import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "ShopFlow — Storefront + AI Sales Agent for WhatsApp & Telegram",
  description:
    "ShopFlow gives your business a Storefront — a mini website that sells as an installable app — plus an AI Sales Agent that answers customers on WhatsApp and Telegram, takes orders, checks stock and hands off to you when it matters.",
  keywords: ["ShopFlow", "storefront", "AI sales agent", "WhatsApp shop", "Telegram shop", "small business", "mini shop"],
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "ShopFlow",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

/** Without this, phones render the desktop page zoomed out. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d5c3f",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Figtree:wght@400..800&display=swap"
          rel="stylesheet"
        />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230d5c3f'/%3E%3Cpath d='M6 11h20l-2-5H8l-2 5zm1 2v9a3 3 0 003 3h12a3 3 0 003-3v-9' stroke='%23f1a33c' stroke-width='2.2' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"
        />
      </head>
      <body className="antialiased bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}

import type { MetadataRoute } from "next";

/**
 * Web App Manifest — makes ShopFlow installable everywhere:
 * Android (Chrome), iOS (Safari "Add to Home Screen") and Windows (Edge/Chrome "Install app").
 * Served automatically at /manifest.webmanifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ShopFlow — Your Shop, Run by an AI Shopkeeper",
    short_name: "ShopFlow",
    description:
      "Give any small business a mini shop website and an AI shopkeeper that answers customers on WhatsApp, takes orders and checks stock.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf6ee",
    theme_color: "#0d5c3f",
    lang: "en",
    categories: ["business", "shopping", "food"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

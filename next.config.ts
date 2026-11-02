import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  async rewrites() {
    return [
      // Shared mini-shop links use /s/<slug>; serve the app shell there and let
      // the SPA convert the path to its hash route (shopflow-app.tsx → /#/s/<slug>).
      { source: "/s/:slug", destination: "/" },
    ];
  },
};

export default nextConfig;

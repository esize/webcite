import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a small self-contained server for the production Docker image.
  output: "standalone",
  // Browser tests run their own dev server, which needs a separate folder.
  distDir: process.env.WEBCITE_DIST_DIR ?? ".next",
  // Loaded once from node_modules, so server components and server rendering share one copy of Yjs.
  serverExternalPackages: ["yjs"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

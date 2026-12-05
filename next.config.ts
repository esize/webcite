import { withPostHogConfig } from "@posthog/nextjs-config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a small self-contained server for the production Docker image.
  output: "standalone",
  // Browser tests run their own dev server, which needs a separate folder.
  distDir: process.env.WEBCITE_DIST_DIR ?? ".next",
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

const posthogApiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
const posthogProjectId = process.env.POSTHOG_PROJECT_ID?.trim();

// Uploads source maps to PostHog Error Tracking, then deletes them from the build.
// Only runs when the key is set, so local and CI builds skip it.
export default posthogApiKey && posthogProjectId
  ? withPostHogConfig(nextConfig, {
      personalApiKey: posthogApiKey,
      projectId: posthogProjectId,
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim(),
      sourcemaps: {
        releaseName: "webcite",
        releaseVersion: process.env.GIT_COMMIT_SHA?.trim() || undefined,
        // A PostHog problem shouldn't block a deploy. The maps are still deleted.
        failOnError: false,
      },
    })
  : nextConfig;

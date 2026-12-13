import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Versions are pinned for the take-home; don't let `next dev` add upgrade instructions to AGENTS.md.
    agentUpgrade: false,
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

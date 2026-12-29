import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // for the Docker image
  // A view opened in the last 30 s opens again at once from the browser's copy, then catches up on what changed since
  // (components/catch-up.tsx), instead of waiting on the server each time.
  experimental: { staleTimes: { dynamic: 30 } },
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

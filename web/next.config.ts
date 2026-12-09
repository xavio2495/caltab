import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  redirects: async () => [{ source: "/deck", destination: "/pitch", permanent: false }],
  // Excel reads the add-in's function list from its own origin
  headers: async () => [{ source: "/excel/:file*", headers: [{ key: "access-control-allow-origin", value: "*" }] }],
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

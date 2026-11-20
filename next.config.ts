import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // Allow the cloud-sandbox preview iframe host (preview-chat-*.space-z.ai)
  // to load /_next/* dev resources. Without this, Next.js 16 dev server
  // rejects the cross-origin request and the preview throws a client-side
  // exception during hydration.
  allowedDevOrigins: [
    "preview-chat-ca48a760-7d7b-4b84-8121-69644c557ce7.space-z.ai",
    "*.space-z.ai",
  ],
};

export default nextConfig;

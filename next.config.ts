import type { NextConfig } from "next";

// The previous deployment and its Render origin remain available for rollback.
// Queue deployments run the complete Next.js API in the same project.
const api = process.env.ROUNDS_WORKER_MODE === "vercel" ? undefined : process.env.ROUNDS_API_ORIGIN;
if (api && !/^https:\/\/[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(api)) {
  throw new Error("ROUNDS_API_ORIGIN must be the HTTPS origin of the Render workspace.");
}
const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: api ? [{ source: "/api/:path*", destination: api + "/api/:path*" }] : [],
      afterFiles: [], fallback: [],
    };
  },
};

export default nextConfig;

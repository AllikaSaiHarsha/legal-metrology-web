import type { NextConfig } from "next";

// The Vercel UI routes authentication and API calls to the Render service.
// The Render build itself leaves this unset and serves the API locally.
const api = process.env.ROUNDS_API_ORIGIN;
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

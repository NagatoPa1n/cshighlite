import type { NextConfig } from "next";

// The browser only talks to this site; /api calls are passed on to the Spring Boot backend,
// so the session cookie works without any CORS setup.
const backend = process.env.BACKEND_URL ?? "https://localhost:8080";

const nextConfig: NextConfig = {
  experimental: {
    // Demo uploads go through the /api pass-through, which otherwise cuts request bodies at 10 MB.
    // Matches the backend's 1GB multipart limit.
    proxyClientMaxBodySize: "1gb",
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;

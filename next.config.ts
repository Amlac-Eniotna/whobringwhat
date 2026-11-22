import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

// Même défaut que app/robots.ts, app/sitemap.ts et app/layout.tsx.
const canonical = new URL(
  process.env.NEXT_PUBLIC_APP_URL || "https://quiramenequoi.fr",
);

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
  // Vercel redirige www vers le domaine nu au niveau du domaine ; hors Vercel
  // (Coolify), c'est à l'app de le faire.
  async redirects() {
    if (canonical.hostname.startsWith("www.")) return [];
    return [
      {
        source: "/:path*",
        // Next lit cette valeur comme une regex : on échappe les points.
        has: [
          {
            type: "host",
            value: `www.${canonical.hostname}`.replace(/\./g, "\\."),
          },
        ],
        destination: `${canonical.origin}/:path*`,
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

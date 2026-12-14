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

// Hôtes secondaires renvoyés vers le domaine canonique : sa variante www et le
// second domaine, avec tirets. Vercel le fait au niveau du domaine ; hors
// Vercel (Coolify), c'est à l'app de le faire.
const redirectedHosts = [
  // Si le domaine canonique est déjà en www, il n'a pas de variante www.
  ...(canonical.hostname.startsWith("www.")
    ? []
    : [`www.${canonical.hostname}`]),
  "qui-ramene-quoi.fr",
  "www.qui-ramene-quoi.fr",
].filter((host) => host !== canonical.hostname);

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
  async redirects() {
    return redirectedHosts.map((host) => ({
      source: "/:path*",
      // Next lit cette valeur comme une regex : on échappe les points.
      has: [{ type: "host" as const, value: host.replace(/\./g, "\\.") }],
      destination: `${canonical.origin}/:path*`,
      permanent: true,
    }));
  },
};

export default nextConfig;

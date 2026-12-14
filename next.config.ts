import type { NextConfig } from "next";

// Supabase do projeto (chave publicável, pode ficar no código). O .env.local, se existir, tem prioridade.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Cabeçalhos de segurança em todas as páginas
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ynklsjyvszzpkcnijsby.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_1aWSi0wIgzooslScJYNXtA_0ez2hVLp",
  },
};

export default nextConfig;

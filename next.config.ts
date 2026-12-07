import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Default de Next es 1MB para Server Actions — una foto de celular sola ya
  // lo supera, así que subir una foto de producto fallaba siempre.
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "looxxamcjyarptfkspge.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;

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
    // Vercel re-optimiza cada combinación (foto x ancho x calidad) y cobra por
    // eso aparte — con el plan gratis esa cuota se agotó y las fotos nuevas
    // (ej. Tequeños) empezaron a devolver 402 en vez de la imagen. Las fotos
    // de Supabase Storage ya salen en buen tamaño/peso, así que no hace falta
    // ese paso: se sirven directo, sin pasar por el optimizador de Vercel.
    unoptimized: true,
  },
};

export default nextConfig;

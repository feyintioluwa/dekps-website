import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "De Kings Perfection Private School",
    short_name: "DKPS",
    description: "DKPS School Management and Academic Platform",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f4f6f9",
    theme_color: "#071f3d",
    icons: [
      {
        src: "/icons/icon-transparent-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-transparent-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
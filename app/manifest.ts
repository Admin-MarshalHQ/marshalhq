import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Setru",
    short_name: "Setru",
    description: "Location marshal shifts and bookings for UK film and TV.",
    lang: "en-GB",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#FFF7F2",
    theme_color: "#FFF7F2",
    icons: [192, 512].map(size => ({
      src: `/brand/setru-${size}.png`,
      type: "image/png",
      sizes: `${size}x${size}`,
    })),
  };
}

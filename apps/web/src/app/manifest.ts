import type { MetadataRoute } from "next";

/** What phones and computers need to install SaloneFarm as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // The id of copies installed before `start_url` changed: keep it, or they become a second app.
    id: "/agent",
    name: "SaloneFarm",
    short_name: "SaloneFarm",
    description: "Empowering Farmers Through Digital Finance.",
    lang: "en",
    start_url: "/open",
    scope: "/",
    display: "standalone",
    background_color: "#f6f7fb",
    theme_color: "#1f2a6b",
    categories: ["finance", "business", "shopping"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      {
        name: "SaloneFarm Market",
        short_name: "Market",
        url: "/market",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}

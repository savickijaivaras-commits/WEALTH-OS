import type { MetadataRoute } from "next";

/** Leidžia programą įsidiegti su ikona. Neprisijungus duomenys nesaugomi: tyčia nėra „service worker“. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Wealth OS",
    short_name: "Wealth OS",
    description: "Asmeninio turto ir investicijų apskaita",
    lang: "lt",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0b0b0d",
    theme_color: "#0b0b0d",
    icons: [
      { src: "/icons/candles-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/candles-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/candles-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

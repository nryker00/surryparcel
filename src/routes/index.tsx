import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/map", replace: true });
  },
  head: () => ({
    meta: [
      { title: "Surry County Tax Office — Field map for Surry County, NC" },
      { name: "description", content: "Map Surry County parcels, view tax data, and keep private notes and photos for every property." },
      { property: "og:title", content: "Surry County Tax Office — Field map for Surry County, NC" },
      { property: "og:description", content: "Map Surry County parcels, view tax data, and keep private notes and photos for every property." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

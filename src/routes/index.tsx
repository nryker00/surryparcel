import { createFileRoute, Link } from "@tanstack/react-router";
import { Camera, LocateFixed, NotebookPen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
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
  component: Index,
});

const features = [
  { icon: Search, title: "Find any parcel", text: "Search by owner, address, or parcel number." },
  { icon: LocateFixed, title: "GPS ready", text: "Jump straight to where you're standing." },
  { icon: NotebookPen, title: "Private notes", text: "Tag and track every property you visit." },
  { icon: Camera, title: "Photos", text: "Attach site photos to each parcel." },
];

function Index() {
  return (
    <main className="topo-bg min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Surry County · North Carolina</p>
        <h1 className="mt-4 max-w-3xl font-display text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-7xl">
          Every parcel. <span className="text-primary">Your notes.</span>
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          A field map built on the county's own GIS and tax records — with notes and photos only you can see.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/map">Open the map</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-lg border bg-card/80 p-5 backdrop-blur">
              <f.icon className="h-5 w-5 text-primary" />
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

import { createFileRoute } from "@tanstack/react-router";

// Relays Surry County's public appraisal card PDF so it opens even when the
// browser blocks the county site directly.
export const Route = createFileRoute("/api/public/record-card")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const id = params.get("id") ?? "";
        if (!/^[0-9A-Za-z-]{4,20}$/.test(id)) return new Response("Invalid parcel id", { status: 400 });
        const res = await fetch(`https://gis.co.surry.nc.us/itspublic/AppraisalCard.aspx?id=${encodeURIComponent(id)}`);
        if (!res.ok) return new Response("County record card unavailable", { status: 502 });
        // dl=1 forces a real file download (phones otherwise only offer "save to Drive" from their viewer).
        const disposition = params.get("dl") === "1" ? "attachment" : "inline";
        return new Response(res.body, {
          headers: {
            "content-type": disposition === "attachment" ? "application/pdf" : (res.headers.get("content-type") ?? "application/pdf"),
            "content-disposition": `${disposition}; filename="record-card-${id}.pdf"`,
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});

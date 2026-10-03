import { createFileRoute } from "@tanstack/react-router";

// Rolling "under construction" scanner. Called once a minute by the scheduler;
// each call checks PER_CALL record cards, one every PACE_MS (gentle on the county).
const PER_CALL = 5;
const PACE_MS = 10_000;
const RESEED_HOURS = 24;
const PARCELS = "https://gis.co.surry.nc.us/arcgis/rest/services/Parcels/MapServer/0/query";
const CARD = "https://gis.co.surry.nc.us/itspublic/AppraisalCard.aspx?id=";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A standalone "UC" token anywhere on any card page.
export function findUc(pages: string[]): string | null {
  for (const [i, t] of pages.entries()) {
    const m = /(^|[^A-Z0-9])UC([^A-Z0-9]|$)/.exec(t);
    if (m) {
      const at = m.index;
      return `Card ${i + 1}: …${t.slice(Math.max(0, at - 40), at + 42).replace(/\s+/g, " ").trim()}…`;
    }
  }
  return null;
}

export const Route = createFileRoute("/api/public/hooks/uc-scan")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data: meta } = await db.from("uc_scan_meta").select("*").eq("id", 1).single();
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        if (!meta || !token || token !== meta.cron_token) return new Response("Unauthorized", { status: 401 });
        const { extractText, getDocumentProxy } = await import("unpdf");

        // 1) Refresh the list of built parcels (one 1000-row page per call).
        const stale = !meta?.last_seeded_at || Date.now() - new Date(meta.last_seeded_at).getTime() > RESEED_HOURS * 3600e3;
        if (meta && (stale || meta.seed_offset > 0)) {
          const qs = new URLSearchParams({
            where: "ParcelBuildingValue > 0", outFields: "Parcel", returnGeometry: "false",
            orderByFields: "OBJECTID", resultOffset: String(meta.seed_offset), resultRecordCount: "1000", f: "json",
          });
          try {
            const j = (await (await fetch(`${PARCELS}?${qs}`)).json()) as { features?: { attributes: { Parcel: string } }[] };
            const rows = (j.features ?? []).map((f) => f.attributes.Parcel).filter(Boolean).map((p) => ({ parcel_id: p, seen_at: new Date().toISOString() }));
            if (rows.length) await db.from("uc_scan").upsert(rows, { onConflict: "parcel_id", ignoreDuplicates: false });
            if (rows.length < 1000) {
              await db.from("uc_scan_meta").update({ seed_offset: 0, last_seeded_at: new Date().toISOString() }).eq("id", 1);
              // Drop parcels that no longer have a building value.
              await db.from("uc_scan").delete().lt("seen_at", new Date(Date.now() - 3 * 86400e3).toISOString());
            } else {
              await db.from("uc_scan_meta").update({ seed_offset: meta.seed_offset + rows.length }).eq("id", 1);
            }
          } catch (e) { console.error("uc seed", e); }
        }

        // 2) Check the least-recently-checked parcels.
        const { data: batch } = await db.from("uc_scan").select("parcel_id")
          .order("checked_at", { ascending: true, nullsFirst: true }).limit(PER_CALL);
        let checked = 0;
        for (const [i, row] of (batch ?? []).entries()) {
          if (i > 0) await sleep(PACE_MS);
          try {
            const res = await fetch(CARD + encodeURIComponent(row.parcel_id));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
            const { text, totalPages } = await extractText(pdf, { mergePages: false });
            const hit = findUc(text as string[]);
            await db.from("uc_scan").update({
              is_uc: !!hit, uc_detail: hit, card_count: totalPages, checked_at: new Date().toISOString(), last_error: null,
            }).eq("parcel_id", row.parcel_id);
            checked++;
          } catch (e) {
            await db.from("uc_scan").update({ checked_at: new Date().toISOString(), last_error: String(e).slice(0, 200) }).eq("parcel_id", row.parcel_id);
          }
        }
        return Response.json({ checked });
      },
    },
  },
});

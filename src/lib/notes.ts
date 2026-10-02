import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const NOTE_TAGS = ["Follow-up", "Visited", "Interested", "Not interested", "Owner contacted", "Issue"] as const;

export type ParcelNote = {
  id: string;
  parcel_id: string;
  parcel_owner: string | null;
  parcel_address: string | null;
  lat: number | null;
  lng: number | null;
  body: string;
  tags: string[];
  created_at: string;
  updated_at: string;
};

export const notesQuery = queryOptions({
  queryKey: ["notes"],
  queryFn: async (): Promise<ParcelNote[]> => {
    const { data, error } = await supabase
      .from("parcel_notes")
      .select("*")
      .gte("created_at", retentionCutoff())
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as ParcelNote[];
  },
});

export type ParcelPhoto = { id: string; parcel_id: string; storage_path: string; caption: string | null; created_at: string; url: string | null | undefined };

export const photosQuery = (parcelId: string) =>
  queryOptions({
    queryKey: ["photos", parcelId],
    queryFn: async (): Promise<ParcelPhoto[]> => {
      const { data, error } = await supabase
        .from("parcel_photos")
        .select("*")
        .gte("created_at", retentionCutoff())
        .eq("parcel_id", parcelId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (!data.length) return [];
      const { data: signed } = await supabase.storage
        .from("parcel-photos")
        .createSignedUrls(data.map((d) => d.storage_path), 3600);
      return data.map((d, i) => ({ ...d, url: signed?.[i]?.signedUrl }));
    },
  });

export const recentPhotosQuery = queryOptions({
  queryKey: ["photos", "recent"],
  queryFn: async (): Promise<ParcelPhoto[]> => {
    const { data, error } = await supabase
      .from("parcel_photos")
      .select("*")
      .gte("created_at", retentionCutoff())
      .order("created_at", { ascending: false })
      .limit(24);
    if (error) throw error;
    if (!data.length) return [];
    const { data: signed } = await supabase.storage
      .from("parcel-photos")
      .createSignedUrls(data.map((d) => d.storage_path), 3600);
    return data.map((d, i) => ({ ...d, url: signed?.[i]?.signedUrl }));
  },
});

export function notesToCsv(notes: ParcelNote[]) {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["Parcel", "Owner", "Address", "Tags", "Note", "Latitude", "Longitude", "Created", "Updated"];
  const rows = notes.map((n) =>
    [n.parcel_id, n.parcel_owner, n.parcel_address, n.tags.join("; "), n.body, n.lat, n.lng, n.created_at, n.updated_at]
      .map(cell)
      .join(","),
  );
  return [head.map(cell).join(","), ...rows].join("\n");
}

export type ParcelReview = { id: string; parcel_id: string; parcel_owner: string | null; parcel_address: string | null; created_at: string };

export const reviewsQuery = queryOptions({
  queryKey: ["reviews"],
  queryFn: async (): Promise<ParcelReview[]> => {
    const { data, error } = await supabase
      .from("parcel_reviews")
      .select("*")
      .gte("created_at", retentionCutoff())
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data as ParcelReview[];
  },
});

/** Notes, photos and review tags are kept for 72 hours, then removed. */
export const RETENTION_HOURS = 72;
export function retentionCutoff() {
  return new Date(Date.now() - RETENTION_HOURS * 3600_000).toISOString();
}

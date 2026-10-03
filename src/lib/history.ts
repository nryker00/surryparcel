import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { propertyAddress, type ParcelFeature } from "@/lib/parcels";
import { retentionCutoff } from "@/lib/notes";

export type HistoryKind = "search" | "select";
export type HistoryEntry = {
  id: string;
  parcel_id: string;
  parcel_owner: string | null;
  parcel_address: string | null;
  kind: HistoryKind;
  created_at: string;
};

export const historyQuery = queryOptions({
  queryKey: ["history"],
  queryFn: async (): Promise<HistoryEntry[]> => {
    const { data, error } = await supabase
      .from("parcel_history" as never)
      .select("*")
      .gte("created_at", retentionCutoff())
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw error;
    return data as unknown as HistoryEntry[];
  },
});

export async function logHistory(f: ParcelFeature, kind: HistoryKind) {
  const p = f.properties;
  if (!p.Parcel) return;
  await supabase.from("parcel_history" as never).insert({
    parcel_id: String(p.Parcel),
    parcel_owner: p.Name1 ?? null,
    parcel_address: propertyAddress(p),
    kind,
  } as never);
}

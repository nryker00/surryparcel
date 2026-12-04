import { supabase } from "@/integrations/supabase/client";
import { fileExpired } from "./export-digest";

/** Removes the signed-in user's photo files older than the retention window. */
export async function purgeExpiredPhotoFiles(userId: string) {
  const bucket = supabase.storage.from("parcel-photos");
  const { data: folders } = await bucket.list(userId, { limit: 1000 });
  const stale: string[] = [];
  for (const f of folders ?? []) {
    if (f.id) continue; // files have ids; parcel folders don't
    const { data: files } = await bucket.list(`${userId}/${f.name}`, { limit: 1000 });
    for (const file of files ?? []) {
      if (file.created_at && fileExpired(file.name, file.created_at)) stale.push(`${userId}/${f.name}/${file.name}`);
    }
  }
  if (stale.length) await bucket.remove(stale);
}

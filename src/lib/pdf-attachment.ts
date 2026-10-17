import { supabase } from "@/integrations/supabase/client";
import { enqueue, isNetworkError } from "@/lib/offline-queue";

/** Materialize cloud-provider files before handing their bytes to storage. */
export async function attachParcelPdf(file: File, parcelId: string): Promise<"uploaded" | "queued"> {
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("Couldn't read this file from Google Drive. Download it to your device, then choose the downloaded PDF.");
  }
  if (!bytes.byteLength) throw new Error("This PDF is empty. Download the complete file and try again.");
  const blob = new Blob([bytes], { type: "application/pdf" });
  // A cached session lets the attachment be queued without an online auth request.
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) throw new Error("Please sign in again before attaching a card.");
  const userId = data.session.user.id;
  const id = crypto.randomUUID();
  const path = `${userId}/${parcelId}/${id}.pdf`;
  const payload = { id, parcel_id: parcelId, storage_path: path, caption: "Annotated record card", user_id: userId };
  const queue = async () => {
    await enqueue({ kind: "pdf", parcel_id: parcelId, blob, user_id: userId, storage_path: path, row_id: id });
    return "queued" as const;
  };
  if (!navigator.onLine) return queue();
  try {
    const uploaded = await supabase.storage.from("parcel-photos").upload(path, blob, { contentType: "application/pdf" });
    if (uploaded.error && !isExistingFile(uploaded.error)) throw uploaded.error;
    const saved = await supabase.from("parcel_photos").insert(payload);
    if (saved.error && saved.error.code !== "23505") throw saved.error;
    return "uploaded";
  } catch (error) {
    if (isNetworkError(error)) return queue();
    throw error;
  }
}

export function isExistingFile(error: { message: string; statusCode?: string | number | undefined }) {
  return String(error.statusCode) === "409" || /already exists|duplicate/i.test(error.message);
}
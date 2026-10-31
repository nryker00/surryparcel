// Offline field queue: notes and photos saved while signal is down are kept in
// the browser (IndexedDB) and uploaded automatically once back online.
import { supabase } from "@/integrations/supabase/client";
import { fieldHaptic } from "@/lib/haptics";

export type QueuedNote = {
  id: string;
  kind: "note";
  created: number;
  user_id?: string;
  payload: {
    parcel_id: string;
    parcel_owner: string | null;
    parcel_address: string | null;
    lat: number | null;
    lng: number | null;
    body: string;
    tags: string[];
  };
};
export type QueuedPhoto = { id: string; kind: "photo"; created: number; user_id?: string; parcel_id: string; blob: Blob; ext: string; type: string };
export type QueuedPdf = { id: string; kind: "pdf"; created: number; parcel_id: string; blob: Blob; user_id: string; storage_path: string; row_id: string };
export type QueueItem = QueuedNote | QueuedPhoto | QueuedPdf;

const DB = "surry-field-queue";
const STORE = "items";
const EVT = "field-queue-change";

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const transaction = d.transaction(STORE, mode);
    const req = fn(transaction.objectStore(STORE));
    transaction.oncomplete = () => { d.close(); res(req.result); };
    transaction.onerror = () => { d.close(); rej(transaction.error); };
    transaction.onabort = () => { d.close(); rej(transaction.error ?? new Error("Device storage is unavailable")); };
  });
}

const notify = () => window.dispatchEvent(new Event(EVT));
export const onQueueChange = (fn: () => void) => {
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
};

export async function enqueue(item: Omit<QueuedNote, "id" | "created"> | Omit<QueuedPhoto, "id" | "created"> | Omit<QueuedPdf, "id" | "created">) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) throw new Error("Please sign in before saving on this device.");
  const userId = data.session.user.id;
  if (item.user_id && item.user_id !== userId) throw new Error("This file belongs to another account.");
  await tx("readwrite", (s) => s.put({ ...item, user_id: userId, id: crypto.randomUUID(), created: Date.now() }));
  fieldHaptic("save");
  notify();
}

export const listQueue = () => tx<QueueItem[]>("readonly", (s) => s.getAll() as IDBRequest<QueueItem[]>);
const removeItem = (id: string) => tx("readwrite", (s) => s.delete(id));

/** True when an error looks like lost connectivity rather than a real rejection. */
export function isNetworkError(e: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = e instanceof Error ? e.message : String((e as any)?.message ?? e);
  return /fetch|network|load failed|timed? ?out/i.test(msg);
}

let flushing = false;
/** Upload everything waiting. Returns how many items were sent. */
export async function flushQueue(): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return 0;
    const items = (await listQueue()).sort((a, b) => a.created - b.created);
    for (const it of items) {
      if (!it.user_id || it.user_id !== u.user.id) continue;
      try {
        if (it.kind === "note") {
          const { error } = await supabase.from("parcel_notes").upsert({ ...it.payload, id: it.id, user_id: it.user_id, created_at: new Date(it.created).toISOString() }, { onConflict: "id" });
          if (error) throw error;
        } else if (it.kind === "pdf") {
          const { error } = await supabase.storage.from("parcel-photos").upload(it.storage_path, it.blob, { contentType: "application/pdf" });
          if (error && String(error.statusCode) !== "409" && !/already exists|duplicate/i.test(error.message)) throw error;
          const { error: rowError } = await supabase.from("parcel_photos").insert({
            id: it.row_id, user_id: it.user_id, parcel_id: it.parcel_id,
            storage_path: it.storage_path, caption: "Annotated record card", created_at: new Date(it.created).toISOString(),
          });
          if (rowError && rowError.code !== "23505") throw rowError;
        } else {
          const path = `${u.user.id}/${it.parcel_id}/${it.id}.${it.ext}`;
          const { error } = await supabase.storage.from("parcel-photos").upload(path, it.blob, { contentType: it.type });
          if (error && String(error.statusCode) !== "409" && !/already exists|duplicate/i.test(error.message)) throw error;
          const { error: e2 } = await supabase.from("parcel_photos").upsert({ id: it.id, user_id: it.user_id, parcel_id: it.parcel_id, storage_path: path, created_at: new Date(it.created).toISOString() }, { onConflict: "id" });
          if (e2) throw e2;
        }
        await removeItem(it.id);
        sent++;
      } catch (e) {
        if (isNetworkError(e)) break; // still offline — try later
        console.error("Saved item is waiting for a later upload attempt", e);
      }
    }
  } finally {
    flushing = false;
    if (sent) notify();
  }
  return sent;
}

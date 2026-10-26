export const EXPORT_AGE_MS = 24 * 60 * 60 * 1000;

export interface DigestNote { parcel_id: string; parcel_address: string | null; body: string; tags: string[] | null }
export interface DigestFile { parcel_id: string; name: string; url: string }
export interface DigestParcel { parcelId: string; address?: string; notes: Array<{ body: string; tags: string[] }>; files: Array<{ name: string; url: string }> }

export function exportCutoff(now = Date.now()): string {
  return new Date(now - EXPORT_AGE_MS).toISOString();
}

/** Groups notes/files by parcel. Returns null when there is nothing to send. */
export function buildDigest(notes: DigestNote[], files: DigestFile[]): DigestParcel[] | null {
  if (!notes.length && !files.length) return null;
  const map = new Map<string, DigestParcel>();
  const get = (id: string) => {
    let p = map.get(id);
    if (!p) { p = { parcelId: id, notes: [], files: [] }; map.set(id, p); }
    return p;
  };
  for (const n of notes) {
    const p = get(n.parcel_id);
    if (n.parcel_address && !p.address) p.address = n.parcel_address;
    p.notes.push({ body: n.body, tags: n.tags ?? [] });
  }
  for (const f of files) get(f.parcel_id).files.push({ name: f.name, url: f.url });
  return [...map.values()];
}

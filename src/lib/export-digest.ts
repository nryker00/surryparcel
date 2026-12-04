export const EXPORT_AGE_MS = 24 * 60 * 60 * 1000;
export const FILE_LIFETIME_SECONDS = 72 * 60 * 60;

/** Both UTC candidates fire daily; only the Eastern 7 AM candidate sends. */
export function isDigestTime(now = new Date()): boolean {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(now) === '07';
}

export function exportFilePath(path: string, id: string, expiresMs: number): string {
  const slash = path.lastIndexOf('/');
  const ext = path.split('.').pop() ?? 'bin';
  return `${path.slice(0, slash + 1)}email-export-${expiresMs}-${id}.${ext}`;
}

export function fileExpired(name: string, createdAt: string, now = Date.now()): boolean {
  const match = /^email-export-(\d+)-/.exec(name);
  const expires = match?.[1] ? Number(match[1]) : Date.parse(createdAt) + FILE_LIFETIME_SECONDS * 1000;
  return now >= expires;
}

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

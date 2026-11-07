// Parses a parcel→neighborhood CSV. Finds Parcel/PIN and Neighborhood/NBHD columns by
// header name; otherwise uses the first column as the parcel and the second as the neighborhood.
function splitRow(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const PIN_HEADS = ["parcel", "pin", "parcelid", "parcelnumber", "parcelno"];
const NBHD_HEADS = ["neighborhood", "neighbourhood", "nbhd", "nbhdcode", "neighborhoodcode", "nbr", "nh", "nbhood"];

export function neighborhoodLabel(code: string, name?: string | null): string {
  return name?.trim() ? `${code} - ${name.trim()}` : code;
}

export function parseNeighborhoodCsv(text: string): { pin: string; neighborhood: string; neighborhoodName?: string }[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = splitRow(lines[0] ?? "").map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  let pc = head.findIndex((h) => PIN_HEADS.includes(h));
  let nc = head.findIndex((h) => NBHD_HEADS.includes(h));
  const nameCol = head.findIndex((h) => ["neighborhoodname", "neighbourhoodname", "nbhdname"].includes(h));
  const hasHeader = pc >= 0 || nc >= 0 || !/\d{6,}/.test(lines[0] ?? "");
  if (pc < 0) pc = nc === 0 ? 1 : 0;
  if (nc < 0) nc = pc === 1 ? 0 : 1;
  const seen = new Map<string, { neighborhood: string; neighborhoodName?: string }>();
  for (const l of lines.slice(hasHeader ? 1 : 0)) {
    const cells = splitRow(l);
    const pin = (cells[pc] ?? "").replace(/[^0-9A-Za-z]/g, "");
    const nb = (cells[nc] ?? "").trim();
    const neighborhoodName = nameCol >= 0 ? cells[nameCol]?.trim() : undefined;
    if (pin && nb && !seen.has(pin)) seen.set(pin, { neighborhood: nb, ...(neighborhoodName ? { neighborhoodName } : {}) });
  }
  return [...seen].map(([pin, values]) => ({ pin, ...values }));
}

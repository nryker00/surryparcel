// Parses an under-construction CSV. Uses a column named Parcel/PIN/Parcel ID if
// present, otherwise the first column. Any other columns become the tooltip detail.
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

export function parseUcCsv(text: string): { pin: string; detail: string | null }[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const first = splitRow(lines[0] ?? "");
  const head = first.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  let col = head.findIndex((h) => ["parcel", "pin", "parcelid", "parcelnumber", "parcelno"].includes(h));
  const hasHeader = col >= 0 || !/\d{6,}/.test(lines[0] ?? "");
  if (col < 0) col = 0;
  const names = hasHeader ? first : [];
  const seen = new Map<string, string | null>();
  for (const l of lines.slice(hasHeader ? 1 : 0)) {
    const cells = splitRow(l);
    const pin = (cells[col] ?? "").replace(/[^0-9A-Za-z]/g, "");
    if (!pin || seen.has(pin)) continue;
    const extra = cells.map((c, i) => (i !== col && c ? (names[i] ? `${names[i]}: ${c}` : c) : "")).filter(Boolean).join(" · ");
    seen.set(pin, extra || null);
  }
  return [...seen].map(([pin, detail]) => ({ pin, detail }));
}

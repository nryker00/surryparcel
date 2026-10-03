import { recordCardUrl } from "@/lib/parcels";

export type ObxfItem = {
  code: string;
  description: string;
  yearBuilt: number | null;
  value: number;
};

const num = (s: string) => Number(s.replace(/,/g, ""));
const isNum = (s: string) => /^-?[\d,]+(\.\d+)?$/.test(s);

// Parse the itemized OB/XF table on the county record card PDF (pdf.js text items).
export async function fetchObxfItems(pin: string): Promise<ObxfItem[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const res = await fetch(recordCardUrl(pin));
  if (!res.ok) throw new Error("Record card unavailable");
  const doc = await pdfjs.getDocument({ data: await res.arrayBuffer() }).promise;
  const items: ObxfItem[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const toks = (tc.items as any[])
      .filter((t) => typeof t.str === "string" && t.str.trim())
      .map((t) => ({ s: t.str.trim() as string, x: t.transform[4] as number, y: t.transform[5] as number }));
    const descH = toks.find((t) => t.s === "DESCRIPTION");
    const codeH = toks.find((t) => t.s === "CODE" && descH && Math.abs(t.y - descH.y) < 3 && t.x < descH.x);
    const aybH = toks.find((t) => t.s === "AYB" && descH && Math.abs(t.y - descH.y) < 3);
    const total = toks.find((t) => t.s.includes("TOTAL OB/XF VALUE"));
    if (!descH || !total) continue;
    const left = (codeH?.x ?? descH.x - 60) - 4;
    const rows = new Map<number, typeof toks>();
    for (const t of toks) {
      if (t.y >= descH.y - 2 || t.y <= total.y + 2 || t.x < left) continue;
      const key = Math.round(t.y / 3);
      rows.set(key, [...(rows.get(key) ?? []), t]);
    }
    for (const row of [...rows.values()]) {
      row.sort((a, b) => a.x - b.x);
      const words = row.flatMap((t) => t.s.split(/\s+/).map((s) => ({ s, x: t.x })));
      const code = words.filter((w) => w.x < descH.x - 4).map((w) => w.s).join(" ");
      const rest = words.filter((w) => w.x >= descH.x - 4).map((w) => w.s);
      const desc: string[] = [];
      let i = 0;
      while (i < rest.length && !isNum(rest[i]!)) desc.push(rest[i++]!);
      const nums = rest.slice(i).filter(isNum).map(num);
      if (!desc.length || nums.length < 3) continue;
      // AYB is located by its header's x-position, not by column index —
      // blank leading columns (COUNT, LTH, WTH) shift the numeric sequence.
      const aybTok = aybH
        ? row.find((t) => Math.abs(t.x - aybH.x) < 8 && /^\d{4}$/.test(t.s))
        : undefined;
      items.push({
        code,
        description: desc.join(" "),
        yearBuilt: aybTok ? Number(aybTok.s) : null,
        value: nums[nums.length - 1]!,
      });
    }
  }
  return items;
}

export const obxfQuery = (pin: string) => ({
  queryKey: ["obxf", pin],
  queryFn: () => fetchObxfItems(pin),
  staleTime: 1000 * 60 * 60,
  retry: 1,
});

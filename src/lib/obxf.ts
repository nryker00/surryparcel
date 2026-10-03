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
    const countH = toks.find((t) => t.s === "COUNT" && descH && Math.abs(t.y - descH.y) < 3 && t.x > descH.x);
    const total = toks.find((t) => t.s.includes("TOTAL OB/XF VALUE"));
    if (!descH || !total) continue;
    const left = (codeH?.x ?? descH.x - 60) - 4;
    // Cluster by vertical proximity: descriptions are sometimes printed a few
    // px above their numbers on the same line, so fixed buckets split them.
    const tableToks = toks
      .filter((t) => t.y < descH.y - 2 && t.y > total.y + 2 && t.x >= left)
      .sort((a, b) => b.y - a.y);
    const rows: (typeof toks)[] = [];
    for (const t of tableToks) {
      const cur = rows[rows.length - 1];
      if (cur && Math.abs(cur[cur.length - 1]!.y - t.y) <= 6) cur.push(t);
      else rows.push([t]);
    }
    // Code/description boundary sits well left of the DESCRIPTION header:
    // some descriptions (e.g. "MH PARK 6") start ~17px left of it.
    const split = descH.x - 25;
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      const code = row.filter((t) => t.x < split).map((t) => t.s).join(" ");
      let desc: string[] = [];
      let nums: number[] = [];
      if (countH) {
        // Description = everything between the split and the COUNT column,
        // so trailing numbers in names ("MH PARK 6") stay in the name.
        desc = row.filter((t) => t.x >= split && t.x < countH.x - 4).map((t) => t.s);
        nums = row.filter((t) => t.x >= countH.x - 4 && isNum(t.s)).map((t) => num(t.s));
      } else {
        const rest = row.filter((t) => t.x >= split).flatMap((t) => t.s.split(/\s+/));
        let i = 0;
        while (i < rest.length && !isNum(rest[i]!)) desc.push(rest[i++]!);
        nums = rest.slice(i).filter(isNum).map(num);
      }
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

import { describe, expect, it } from "vitest";
import { parseUcCsv } from "./uc-csv";

describe("parseUcCsv", () => {
  it("reads the PIN column by header and keeps other columns as detail", () => {
    expect(parseUcCsv("Owner,PIN\nSmith,408100871296\n")).toEqual([{ pin: "408100871296", detail: "Owner: Smith" }]);
  });
  it("uses the first column without a header and drops duplicates", () => {
    expect(parseUcCsv("590700025308\n590700025308\n499720920487").map((r) => r.pin)).toEqual(["590700025308", "499720920487"]);
  });
});

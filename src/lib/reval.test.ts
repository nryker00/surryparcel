import { describe, expect, it } from "vitest";
import { changedCsv, hasBuilding, orderRoad, sweepOrder, type SweepParcel } from "./reval";

const p = (house: number | null, extra: Partial<SweepParcel> = {}): SweepParcel => ({
  pin: `P${house}`, house, street: "OAK RIDGE RD", address: `${house} OAK RIDGE RD`, owner: null, lat: null, lng: null,
  included: true, status: "pending", note: "", reviewedAt: null, ...extra,
});

describe("reval sweep order", () => {
  it("omits parcels without a positive building value", () => {
    expect([undefined, null, 0, -1, 100].filter((value) => hasBuilding({ ParcelBuildingValue: value }))).toEqual([100]);
  });
  it("uses the connected route order and skips excluded stops", () => {
    const parcels = [p(101), p(103, { street: "SIDE RD" }), p(102), p(104, { included: false })];
    expect(sweepOrder(parcels, ["OAK RIDGE RD", "SIDE RD"], ["P101", "P103", "P104", "P102"]).map((x) => x.pin)).toEqual(["P101", "P103", "P102"]);
  });
  it("walks odd addresses ascending, then even addresses descending", () => {
    const order = orderRoad([p(112), p(105), p(124), p(101), p(109), p(102)]).map((x) => x.house);
    expect(order).toEqual([101, 105, 109, 124, 112, 102]);
  });
  it("skips parcels excluded from the neighborhood", () => {
    const order = sweepOrder([p(101), p(103, { included: false }), p(102)], ["OAK RIDGE RD"]).map((x) => x.house);
    expect(order).toEqual([101, 102]);
  });
  it("exports only changed parcels", () => {
    const csv = changedCsv({ id: "1", name: "0412", township: null, roads: ["OAK RIDGE RD"], created: "", parcels: [p(101, { status: "changed", note: "deck" }), p(103, { status: "nochange" })] });
    expect(csv.split("\n")).toHaveLength(2);
    expect(csv).toContain("P101");
    expect(csv).not.toContain("P103");
  });
});

it("never displays or exports duplicate inspection stops from legacy county records", () => {
  expect(sweepOrder([p(101), p(101), p(102)], ["OAK RIDGE RD"]).map((p) => p.pin)).toEqual(["P101", "P102"]);
});

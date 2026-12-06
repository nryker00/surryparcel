import { describe, expect, it } from "vitest";
import { parseVoiceCommand, parseVoiceCommands } from "./voice-sketch";

const codes = ["BAS", "FOP", "WDD"];

describe("parseVoiceCommand", () => {
  it("up 7 moves 7 feet up", () => {
    expect(parseVoiceCommand("Up 7", codes)).toEqual({ kind: "move", dx: 0, dy: -1, feet: 7 });
  });
  it("left 25 moves 25 feet left", () => {
    expect(parseVoiceCommand("left 25", codes)).toEqual({ kind: "move", dx: -1, dy: 0, feet: 25 });
  });
  it("spoken words become numbers", () => {
    expect(parseVoiceCommand("right twenty five", codes)).toMatchObject({ dx: 1, feet: 25 });
  });
  it("undo, close and code", () => {
    expect(parseVoiceCommand("undo", codes)).toEqual({ kind: "undo" });
    expect(parseVoiceCommand("close", codes)).toEqual({ kind: "close" });
    expect(parseVoiceCommand("code F O P", codes)).toEqual({ kind: "code", code: "FOP" });
  });
  it("rejects a direction without a length", () => {
    expect(parseVoiceCommand("down", codes)).toBeNull();
  });
});

describe("expanded voice commands", () => {
  const all = ["BAS", "FOP", "FSP", "FGR", "WDD", "FUS", "PTO", "FBM"];
  it("northeast 8 draws a 45° wall 8 feet long", () => {
    const c = parseVoiceCommand("northeast 8", all) as { dx: number; dy: number; feet: number };
    expect(c.feet).toBe(8);
    expect(c.dx).toBeCloseTo(Math.SQRT1_2);
    expect(c.dy).toBeCloseTo(-Math.SQRT1_2);
  });
  it("down-left is a diagonal", () => {
    expect(parseVoiceCommand("down-left 6", all)).toMatchObject({ feet: 6 });
    expect((parseVoiceCommand("down left 6", all) as { dx: number }).dx).toBeLessThan(0);
  });
  it("half feet and decimals", () => {
    expect(parseVoiceCommand("right 12 and a half", all)).toMatchObject({ feet: 12.5 });
    expect(parseVoiceCommand("up 8.3", all)).toMatchObject({ feet: 8.3 });
    expect(parseVoiceCommand("up eight point three", all)).toMatchObject({ feet: 8.3 });
  });
  it("everyday names pick CAMA codes", () => {
    expect(parseVoiceCommand("garage", all)).toEqual({ kind: "code", code: "FGR" });
    expect(parseVoiceCommand("first floor", all)).toEqual({ kind: "code", code: "BAS" });
    expect(parseVoiceCommand("screen porch", all)).toEqual({ kind: "code", code: "FSP" });
    expect(parseVoiceCommand("porch", all)).toEqual({ kind: "code", code: "FOP" });
    expect(parseVoiceCommand("basement", all)).toEqual({ kind: "code", code: "FBM" });
    expect(parseVoiceCommand("deck", all)).toEqual({ kind: "code", code: "WDD" });
  });
  it("workflow commands", () => {
    expect(parseVoiceCommand("new area", all)).toEqual({ kind: "newArea" });
    expect(parseVoiceCommand("switch end", all)).toEqual({ kind: "switchEnd" });
    expect(parseVoiceCommand("save sketch", all)).toEqual({ kind: "save" });
  });
});

it("separates walls without punctuation", () => {
  expect(parseVoiceCommands("right 24 up 16 left 10", codes)).toEqual([
    { kind: "move", dx: 1, dy: 0, feet: 24 },
    { kind: "move", dx: 0, dy: -1, feet: 16 },
    { kind: "move", dx: -1, dy: 0, feet: 10 },
  ]);
});

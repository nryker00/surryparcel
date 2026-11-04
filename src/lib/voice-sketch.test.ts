import { describe, expect, it } from "vitest";
import { parseVoiceCommand } from "./voice-sketch";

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

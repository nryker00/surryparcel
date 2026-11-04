export type VoiceCommand =
  | { kind: "move"; dx: number; dy: number; feet: number }
  | { kind: "undo" }
  | { kind: "close" }
  | { kind: "code"; code: string };

const DIRS: Record<string, [number, number]> = {
  up: [0, -1], north: [0, -1],
  down: [0, 1], south: [0, 1],
  left: [-1, 0], west: [-1, 0],
  right: [1, 0], east: [1, 0], write: [1, 0],
};

const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseNumber(tokens: string[]): number | null {
  const joined = tokens.join(" ");
  const digits = joined.match(/\d+(\.\d+)?/);
  if (digits) return parseFloat(digits[0]);
  let total = 0, cur = 0, seen = false;
  for (const t of tokens) {
    if (t === "hundred") { cur = (cur || 1) * 100; seen = true; continue; }
    if (t in WORDS) { cur += WORDS[t]!; seen = true; }
  }
  total += cur;
  return seen ? total : null;
}

/** Parse a spoken phrase such as "up 7", "left twenty five", "undo", "close", "code FOP". */
export function parseVoiceCommand(text: string, codes: readonly string[]): VoiceCommand | null {
  const tokens = text.toLowerCase().replace(/[^a-z0-9. ]/g, " ").split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  if (tokens.some((t) => t === "undo" || t === "back")) return { kind: "undo" };
  if (tokens.some((t) => t === "close" || t === "finish")) return { kind: "close" };
  const ci = tokens.indexOf("code");
  if (ci >= 0) {
    const rest = tokens.slice(ci + 1).join("").toUpperCase();
    const code = codes.find((c) => rest.startsWith(c)) ?? codes.find((c) => rest === c.split("").join(""));
    return code ? { kind: "code", code } : null;
  }
  const di = tokens.findIndex((t) => t in DIRS);
  if (di < 0) return null;
  const feet = parseNumber(tokens.slice(di + 1));
  if (feet == null || feet <= 0) return null;
  const [dx, dy] = DIRS[tokens[di]!]!;
  return { kind: "move", dx, dy, feet };
}

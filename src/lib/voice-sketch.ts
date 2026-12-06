export type VoiceCommand =
  | { kind: "move"; dx: number; dy: number; feet: number }
  | { kind: "undo" }
  | { kind: "close" }
  | { kind: "newArea"; code?: string }
  | { kind: "squareOff" }
  | { kind: "adjust"; mode: "add" | "subtract" | "set"; feet: number }
  | { kind: "bump"; width: number; depth: number; side: "left" | "right" }
  | { kind: "switchEnd" }
  | { kind: "save" }
  | { kind: "code"; code: string };

const D = Math.SQRT1_2;
const DIRS: Record<string, [number, number]> = {
  up: [0, -1], north: [0, -1],
  down: [0, 1], south: [0, 1],
  left: [-1, 0], west: [-1, 0],
  right: [1, 0], east: [1, 0], write: [1, 0],
  upright: [D, -D], northeast: [D, -D],
  downright: [D, D], southeast: [D, D],
  upleft: [-D, -D], northwest: [-D, -D],
  downleft: [-D, D], southwest: [-D, D],
};

/** Everyday names for CAMA codes; longest phrases are matched first. */
export const CODE_NAMES: Record<string, string> = {
  "finished garage": "FGR", "unfinished garage": "UGR", garage: "FGR",
  "first floor": "BAS", base: "BAS", "base area": "BAS",
  "second floor": "FUS", "upper story": "FUS", "upper floor": "FUS",
  deck: "WDD", "wood deck": "WDD",
  "screen porch": "FSP", "screened porch": "FSP", "open porch": "FOP", porch: "FOP",
  "enclosed porch": "FEP",
  patio: "PTO", basement: "FBM", "finished basement": "FBM", "unfinished basement": "UBM",
  carport: "FCP", stoop: "STP", canopy: "CAN", attic: "FAT", loft: "LFT",
  "sun room": "SRH", sunroom: "SRH", storage: "FST",
};

const WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseNumber(tokens: string[]): number | null {
  const joined = tokens.join(" ");
  const half = /\band a half\b|\bhalf\b/.test(joined) ? 0.5 : 0;
  const digits = joined.match(/\d+(\.\d+)?/);
  if (digits) return parseFloat(digits[0]) + (digits[0].includes(".") ? 0 : half);
  let cur = 0, seen = false, frac = "", afterPoint = false;
  for (const t of tokens) {
    if (t === "point") { afterPoint = true; continue; }
    if (t === "hundred" && !afterPoint) { cur = (cur || 1) * 100; seen = true; continue; }
    if (t in WORDS) {
      if (afterPoint) { const value = WORDS[t]; if (value !== undefined && value < 10) frac += String(value); }
      else { cur += WORDS[t] ?? 0; seen = true; }
    }
  }
  if (!seen) return null;
  return cur + (frac ? parseFloat(`0.${frac}`) : half);
}

/** Parse a spoken phrase such as "up 7", "northeast 8", "left 12 and a half", "garage", "new area". */
export function parseVoiceCommand(text: string, codes: readonly string[]): VoiceCommand | null {
  const clean = text.toLowerCase().replace(/(up|down)[\s-]+(right|left)/g, "$1$2").replace(/[^a-z0-9. ]/g, " ");
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  const phrase = ` ${tokens.join(" ")} `;
  if (/ save( the)? sketch /.test(phrase) || phrase === " save ") return { kind: "save" };
  const named = Object.keys(CODE_NAMES).sort((a, b) => b.length - a.length).find(n => phrase.includes(` ${n} `));
  const namedCode = named ? CODE_NAMES[named] : undefined;
  if (/ (new|next|add) (area|subarea|section) /.test(phrase) || / start /.test(phrase)) {
    if (namedCode && codes.includes(namedCode)) return { kind: "newArea", code: namedCode };
    if (namedCode) return null;
    return { kind: "newArea" };
  }
  if (/ square off | snap close /.test(phrase)) return { kind: "squareOff" };
  const adjustment = clean.match(/^(add|shorten|change to) (.+)$/);
  if (adjustment) {
    const feet = parseNumber((adjustment[2] ?? '').split(/\s+/));
    if (feet === null || feet <= 0) return null;
    return { kind: "adjust", mode: adjustment[1] === "add" ? "add" : adjustment[1] === "shorten" ? "subtract" : "set", feet };
  }
  const bump = clean.match(/^(?:bump out|box out|bay window)(?: (left|right))? (.+) by (.+)$/);
  if (bump) {
    const width = parseNumber((bump[2] ?? '').split(/\s+/)), depth = parseNumber((bump[3] ?? '').split(/\s+/));
    return width && depth && width > 0 && depth > 0 ? { kind: "bump", width, depth, side: bump[1] === "right" ? "right" : "left" } : null;
  }
  if (/ (switch|flip|swap) (the )?end /.test(phrase)) return { kind: "switchEnd" };
  if (tokens.some((t) => t === "undo" || t === "back")) return { kind: "undo" };
  if (tokens.some((t) => t === "close" || t === "finish")) return { kind: "close" };
  const ci = tokens.indexOf("code");
  if (ci >= 0) {
    const rest = tokens.slice(ci + 1).join("").toUpperCase();
    const code = codes.find((c) => rest.startsWith(c));
    if (code) return { kind: "code", code };
  }
  const di = tokens.findIndex((t) => t in DIRS);
  if (di >= 0) {
    const feet = parseNumber(tokens.slice(di + 1));
    if (feet == null || feet <= 0) return null;
    const direction = DIRS[tokens[di] ?? ""];
    if (!direction) return null;
    const [dx, dy] = direction;
    return { kind: "move", dx, dy, feet };
  }
  const names = Object.keys(CODE_NAMES).sort((a, b) => b.length - a.length);
  const name = names.find((n) => phrase.includes(` ${n} `));
  const code = name ? CODE_NAMES[name] : undefined;
  if (code && codes.includes(code)) return { kind: "code", code };
  return null;
}

/** Split at command boundaries, not the "and" in "twelve and a half". */
export function parseVoiceCommands(text: string, codes: readonly string[]): VoiceCommand[] | null {
  const normalized = text.toLowerCase().replace(/(up|down)[\s-]+(right|left)/g, "$1$2").replace(/(north|south)[\s-]+(east|west)/g, "$1$2");
  const boundary = /(?<=[0-9])\s+(?=(?:left|right)\s)|[,;]|\b(?:and then|then)\b|\band\b(?=\s+(?:up|down|left|right|north|south|east|west|undo|close|new|save|code|square|snap|shorten|change|bump|box)\b)|(?<=\S)\s+(?=(?:up|down|north|south|east|west)(?:right|left|east|west)?\s+(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty))/g;
  const phrases = normalized.split(boundary).map(p => p.trim()).filter(Boolean);
  const commands: VoiceCommand[] = [];
  for (const phrase of phrases) {
    const command = parseVoiceCommand(phrase, codes);
    if (!command) return null;
    commands.push(command);
  }
  // Saving is always a separate utterance so it cannot race a draft update.
  if (commands.length > 1 && commands.some(c => c.kind === "save")) return null;
  return commands.length ? commands : null;
}

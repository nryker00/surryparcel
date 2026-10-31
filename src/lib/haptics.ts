/** Optional, brief Android feedback; unsupported devices simply do nothing. */
export function fieldHaptic(kind: "select" | "snap" | "save") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try { navigator.vibrate(kind === "save" ? [15, 35, 15] : kind === "snap" ? 12 : 8); } catch { /* Device policy may disable vibration. */ }
}
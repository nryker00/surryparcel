/** Angles (degrees) the S Pen hover line snaps to: every multiple of 30° and 45° (0, 30, 45, 60, 90, …). */
export const SNAP_ANGLES = Array.from(new Set([
  ...Array.from({ length: 12 }, (_, i) => i * 30),
  ...Array.from({ length: 8 }, (_, i) => i * 45),
])).sort((a, b) => a - b);

/** Snap a raw pen offset (feet, sketch coords) to the nearest allowed angle and a whole-foot length. */
export function snapPenOffset(dx: number, dy: number): { x: number; y: number } {
  const len = Math.round(Math.hypot(dx, dy));
  if (len < 1) return { x: 0, y: 0 };
  const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  let best = 0, bestDiff = Infinity;
  for (const a of [...SNAP_ANGLES, 360]) {
    const d = Math.abs(deg - a);
    if (d < bestDiff) { bestDiff = d; best = a % 360; }
  }
  const r = (best * Math.PI) / 180;
  const clean = (v: number) => Math.round(v * 1000) / 1000 + 0;
  return { x: clean(len * Math.cos(r)), y: clean(len * Math.sin(r)) };
}

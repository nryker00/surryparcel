type Point = { x: number; y: number };

/** The last committed point is the active end, also when point order is reversed. */
export function activeSketchEnd(points: readonly Point[], fallback: Point): Point {
  const end = points.at(-1) ?? fallback;
  return { x: end.x, y: end.y };
}
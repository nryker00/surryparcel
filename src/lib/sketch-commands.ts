import type { VoiceCommand } from './voice-sketch';

export type SketchPoint = { x: number; y: number; c?: boolean };
export type SketchSection = { code: string; start: SketchPoint; pts: SketchPoint[]; label?: { dx: number; dy: number } | undefined; manual?: number };
export function closedSection(s: SketchSection): boolean {
  const end = s.pts.at(-1);
  return s.pts.length >= 4 && !!end && Math.hypot(end.x - s.start.x, end.y - s.start.y) < .01;
}
export function closureGap(s: SketchSection) {
  const end = s.pts.at(-1) ?? s.start;
  return { x: s.start.x - end.x, y: s.start.y - end.y, feet: Math.hypot(s.start.x - end.x, s.start.y - end.y) };
}
export function dimensionOffset(a: SketchPoint, b: SketchPoint, pts: SketchPoint[], distance: number) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length;
  const center = { x: pts.reduce((v, p) => v + p.x, 0) / pts.length, y: pts.reduce((v, p) => v + p.y, 0) / pts.length };
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  if ((mx - center.x) * nx + (my - center.y) * ny < 0) { nx = -nx; ny = -ny; }
  return { nx, ny, x: mx + nx * distance, y: my + ny * distance };
}
export function sketchFill(code: string, living: boolean) {
  if (living) return '--sketch-living';
  if (['FGR', 'UGR', 'FCP', 'UCP'].includes(code)) return '--sketch-garage';
  if (['WDD', 'PTO', 'FOP', 'UOP', 'FSP', 'STP'].includes(code)) return '--sketch-outdoor';
  return '--sketch-unfinished';
}
/** Apply a complete utterance transactionally; rejected commands leave the draft untouched. */
export function applySketchCommands(sections: SketchSection[], active: number, commands: VoiceCommand[]): { sections: SketchSection[]; active: number; message: string; save: boolean } {
  const next = sections.map(s => ({ ...s, start: { ...s.start }, pts: s.pts.map(p => ({ ...p })) }));
  let index = active;
  for (const command of commands) {
    const s = next[index];
    if (!s) throw new Error('Select an area first.');
    const end = s.pts.at(-1) ?? s.start;
    if (command.kind === 'save') continue;
    if (command.kind === 'newArea') { next.push({ code: command.code ?? 'FOP', start: { ...end }, pts: [{ ...end }] }); index = next.length - 1; continue; }
    if (command.kind === 'code') { s.code = command.code; continue; }
    if (s.manual !== undefined) throw new Error('Select a drawn area for wall commands.');
    if (command.kind === 'undo') { if (s.pts.length < 2) throw new Error('No wall to undo.'); s.pts.pop(); while (s.pts.at(-1)?.c) s.pts.pop(); continue; }
    if (closedSection(s)) throw new Error('This area is closed. Undo or start a new area.');
    if (command.kind === 'switchEnd') { s.pts.reverse(); s.start = { ...(s.pts[0] ?? s.start) }; continue; }
    if (command.kind === 'move') { s.pts.push({ x: end.x + command.dx * command.feet, y: end.y + command.dy * command.feet }); continue; }
    if (command.kind === 'close' || command.kind === 'squareOff') {
      if (s.pts.length < 3) throw new Error('Draw at least two walls before closing.');
      if (command.kind === 'squareOff' && Math.abs(end.x - s.start.x) > .01 && Math.abs(end.y - s.start.y) > .01) {
        const prev = s.pts.at(-2) ?? s.start;
        s.pts.push(Math.abs(end.x - prev.x) >= Math.abs(end.y - prev.y) ? { x: end.x, y: s.start.y } : { x: s.start.x, y: end.y });
      }
      s.pts.push({ ...s.start }); continue;
    }
    const previous = s.pts.at(-2);
    if (!previous || end.c || previous.c) throw new Error('A straight previous wall is required.');
    const length = Math.hypot(end.x - previous.x, end.y - previous.y);
    if (length < .01) throw new Error('The previous wall has no length.');
    const dx = (end.x - previous.x) / length, dy = (end.y - previous.y) / length;
    if (command.kind === 'adjust') {
      const target = command.mode === 'set' ? command.feet : length + (command.mode === 'add' ? command.feet : -command.feet);
      if (target <= 0) throw new Error('The wall length must stay positive.');
      s.pts[s.pts.length - 1] = { x: previous.x + dx * target, y: previous.y + dy * target };
    } else if (command.kind === 'bump') {
      // Left/right are relative to the previous wall, not a geographic bearing.
      const sign = command.side === 'right' ? -1 : 1;
      const nx = dy * sign, ny = -dx * sign;
      const a = { x: end.x + nx * command.depth, y: end.y + ny * command.depth };
      const b = { x: a.x + dx * command.width, y: a.y + dy * command.width };
      s.pts.push(a, b, { x: b.x - nx * command.depth, y: b.y - ny * command.depth });
    }
  }
  return { sections: next, active: index, message: `${commands.length} command${commands.length === 1 ? '' : 's'} applied`, save: commands.some(c => c.kind === 'save') };
}

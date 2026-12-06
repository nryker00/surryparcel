import { describe, expect, it } from 'vitest';
import { applySketchCommands, closureGap, closedSection, type SketchSection } from './sketch-commands';
import { parseVoiceCommands } from './voice-sketch';
const codes = ['BAS', 'FGR', 'WDD', 'FUS'];
const initial = (): SketchSection[] => [{ code: 'BAS', start: { x: 0, y: 0 }, pts: [{ x: 0, y: 0 }] }];
function run(text: string, sections = initial()) {
  const commands = parseVoiceCommands(text, codes);
  if (!commands) throw new Error('Parse failed');
  return applySketchCommands(sections, 0, commands);
}
describe('field voice sketch commands', () => {
  it('right 24, up 16, left 10 applies three successive walls', () => {
    expect(run('right 24, up 16, left 10').sections[0]?.pts).toEqual([{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: -16 }, { x: 14, y: -16 }]);
  });
  it('preserves half feet when splitting chained commands', () => {
    expect(run('right twelve and a half and up eight point three').sections[0]?.pts.at(-1)).toEqual({ x: 12.5, y: -8.3 });
  });
  it('square off closes using perpendicular return walls', () => {
    const section = run('right 24, up 16, square off').sections[0];
    if (!section) throw new Error('Missing area');
    expect(section.pts).toEqual([{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: -16 }, { x: 0, y: -16 }, { x: 0, y: 0 }]);
    expect(closedSection(section)).toBe(true);
    expect(closureGap(section).feet).toBe(0);
  });
  it('add two feet extends the previous 24-foot wall to 26 feet', () => {
    expect(run('right 24, add 2 feet').sections[0]?.pts.at(-1)).toEqual({ x: 26, y: 0 });
  });
  it('shorten one foot reduces the previous 24-foot wall to 23 feet', () => {
    expect(run('right 24, shorten 1 foot').sections[0]?.pts.at(-1)).toEqual({ x: 23, y: 0 });
  });
  it('change to 28 feet sets the previous wall length', () => {
    expect(run('right 24, change to 28 feet').sections[0]?.pts.at(-1)).toEqual({ x: 28, y: 0 });
  });
  it('box out 6 by 2 projects left relative to the previous wall', () => {
    expect(run('right 24, box out 6 by 2').sections[0]?.pts.slice(-3)).toEqual([{ x: 24, y: -2 }, { x: 30, y: -2 }, { x: 30, y: 0 }]);
  });
  it('new area garage creates FGR at the current active end', () => {
    const result = run('right 24, new area garage');
    expect(result.active).toBe(1);
    expect(result.sections[1]).toEqual({ code: 'FGR', start: { x: 24, y: 0 }, pts: [{ x: 24, y: 0 }] });
  });
  it('switch to deck uses only the allowlisted WDD code', () => {
    expect(run('switch to deck').sections[0]?.code).toBe('WDD');
    expect(parseVoiceCommands('code XYZ', codes)).toBeNull();
  });
  it('rejects an invalid utterance instead of applying its first wall', () => {
    expect(parseVoiceCommands('right 24, nonsense', codes)).toBeNull();
  });
  it('keeps the original draft when a correction would erase the wall', () => {
    const sections = initial();
    expect(() => run('right 24, shorten 30', sections)).toThrow('positive');
    expect(sections[0]?.pts).toEqual([{ x: 0, y: 0 }]);
  });
  it('saving cannot race commands in the same utterance', () => {
    expect(parseVoiceCommands('right 24, save sketch', codes)).toBeNull();
  });
});

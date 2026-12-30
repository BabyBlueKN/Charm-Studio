/** How the samples of the test of the limits print: those that stand safely first, as one object, and then the tips in their rack, so that nothing is printed after them that a loose one could hit. */
import { joinedFoot, type FigureInput, type FigurePart, type PartInput } from '@charm-studio/bambu3mf';
import { holdDefaults } from '@charm-studio/defaults';
import type { RulePart, RulePiece } from '@charm-studio/mesh';

const nameOf = (s: RulePart): string => `Sample ${s.number}`;
export function ruleParts({ samples, rack }: RulePiece): Pick<FigureInput, 'byColour'> & { parts: FigurePart[] } {
  // No brim anywhere: the slicer's own would hold the tips, and then nothing is learned of them.
  const part = (name: string, { positions, indices, at: [x, y] }: RulePiece['rack'], turn: 1 | 2, own: FigurePart['own'] = {}): FigurePart => ({ name, filament: 1, positions, indices, support: false, object: `${turn}`, stay: { plate: 0, at: { x, y, spin: 0 } }, own: { brim_type: 'no_brim', print_turn: `${turn}`, ...own } });
  const tips = samples.filter((s) => s.shape === 'tip').flatMap((s): PartInput[] => {
    const foot = s.way === 'foot' ? joinedFoot({ positions: s.positions, indices: s.indices, filament: 1 }, holdDefaults) : null;
    return [{ name: nameOf(s), filament: 1, settings: {}, mesh: { positions: s.positions, indices: s.indices } }, ...(foot ? [{ ...foot.part, name: `${nameOf(s)}, foot` }] : [])];
  });
  return { byColour: true, parts: [...samples.filter((s) => s.shape !== 'tip').map((s) => part(nameOf(s), s, 1, s.way === 'care' ? { care_places: '1' } : {})), { ...part('Rack', rack, 2), with: tips }] };
}

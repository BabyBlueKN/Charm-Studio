/** How one sample of the support test is held: by the slicer, by our ribs, by what was made with it, or by nothing. Also for the tool that slices them (tools/bambu/fan-check.ts). */
import { WEAK, type FigurePart } from '@charm-studio/bambu3mf';
import { letGoDefaults } from '@charm-studio/defaults';
import type { LetGoSample } from '@charm-studio/mesh';

export function samplePart({ number, way, positions, indices, hidden, below }: LetGoSample): FigurePart {
  const part: FigurePart = { name: `Sample ${number}`, filament: 1, positions, indices };
  if (way === 'tree') return part;
  if (way === 'points') return { ...part, hidden, fanAnyway: true, own: { own_cradle: '3' } };
  return { ...part, support: false, ...((way === 'bridge' || way === 'free') && { sample: letGoDefaults.slow }), ...(below && { with: [{ name: `Sample ${number}, support`, filament: 1, mesh: below, settings: way === 'lid' ? letGoDefaults.lid : WEAK }] }) };
}

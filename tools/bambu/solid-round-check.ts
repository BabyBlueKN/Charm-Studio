/**
 * Slices a block with a hole for an insert and one for a screw, filled 15 % (W-86), and measures in the G-code how solid the ring round each
 * hole is on every layer, for several ways to ask for it. Bambu Studio gets a temporary folder for its settings, and nothing is printed.
 *
 *   node --import tsx tools/bambu/solid-round-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--picture folder]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFigureProject, type FigurePart, type PartInput } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { mechanicalDefaults } from '@charm-studio/defaults';
import { chosen, firstChoice, solidRound, type SolidZone } from '@charm-studio/document';
import { loadEngine } from '@charm-studio/mesh';
import { boxOf, drawn, linesOf, ringOf, saysOf, sliced } from './sliceLines';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const printerId = arg('--printer', 'N2S'), picture = arg('--picture', '');
const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(basic, basic.colours[0]!)];
const { Manifold: M } = await loadEngine();
const W = 50, D = 25, H = 16, zones = (['M3', 'M4'] as const).map((size, i): SolidZone => ({ ...solidRound(chosen(firstChoice('insert'), { size }))!, at: [i ? 12 : -12, 0, H], n: [0, 0, 1] }));
const body = zones.reduce((b, z) => b.subtract(M.cylinder(z.depthMm! + 1, z.holeMm / 2, z.holeMm / 2, 64).translate([z.at[0], z.at[1], H - z.depthMm!])), M.cube([W, D, H], true).translate([0, 0, H / 2]));
const g = body.getMesh(), mesh = { positions: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) };

type Settings = PartInput['settings'];
const pc = (v: number): string => `${Math.round(100 * v)} %`, mean = (l: readonly number[]): number => l.reduce((n, v) => n + v, 0) / l.length;
function slice(name: string, settings: Settings | null): void {
  // The app has one way; the others are only tried here.
  (mechanicalDefaults as { solid: object }).solid = { ...mechanicalDefaults.solid, settings: settings ?? {}, walls: Number(settings?.wall_loops ?? 0) };
  const part: FigurePart = { name: 'Block', filament: 1, ...mesh, own: { sparse_infill_density: '15%' }, ...(settings && { solid: zones }) };
  const r = buildFigureProject({ title: 'check', estimate: true, catalog, presets, printerId, filaments, parts: [part] });
  if (!r.ok) { console.log(name, r.issues.map((i) => i.message).join('; ')); return; }
  const code = sliced(r.bytes, arg('--studio', 'C:/Program Files/Bambu Studio'));
  if (typeof code === 'string') { console.log(name, code); return; }
  const layers = linesOf(code[0]!), [x0, y0, x1, y1] = boxOf(layers), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, { time, grams } = saysOf(code[0]!), says = r.estimate![0]!;
  const said = zones.map((z, k) => {
    const { deep, under, away } = ringOf(layers, { at: [cx + z.at[0], cy + z.at[1]], hole: z.holeMm / 2, out: z.wideMm / 2, top: H, low: H - z.depthMm! }), least = deep.reduce((a, b) => (b.share < a.share ? b : a));
    return `${k ? 'M4' : 'M3'}: ring ${pc(mean(deep.map((d) => d.share)))}, least ${pc(least.share)} at ${least.h}; under it ${pc(mean(under))}, least ${pc(Math.min(...under))}; elsewhere ${pc(mean(away))}`;
  });
  console.log(`${name} (${time}, ${grams} g; worked out by the app: ${Math.round(says.seconds / 6) / 10} min, ${Math.round(100 * says.grams) / 100} g)\n  ${said.join('\n  ')}`);
  if (!picture) return;
  const h = [...layers.keys()].reduce((a, b) => (Math.abs(b - (H - 4)) < Math.abs(a - (H - 4)) ? b : a)), d = drawn(layers.get(h)!, [x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
  mkdirSync(picture, { recursive: true });
  writeFileSync(join(picture, `${name.replace(/\W+/g, '-')}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height + 40}"><rect width="100%" height="100%" fill="#fff"/><g transform="translate(0,40)">${d.body}</g><text x="12" y="27" font-family="Segoe UI, Arial" font-size="20" fill="#111">${name}, layer at ${h} mm, seen from above</text></svg>`);
}
const full = { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' }, only = arg('--only', '');
for (const [name, s] of [['nothing', null], ['filling 100 % zig-zag', full], ['filling 100 % concentric', { ...full, sparse_infill_pattern: 'concentric' }], ['six walls', { wall_loops: '6' }], ['six walls and 100 %', { ...full, wall_loops: '6' }]] as [string, Settings | null][]) if (!only || name.includes(only)) slice(name, s);

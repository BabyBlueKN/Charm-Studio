/**
 * Slices a block with a hole for an insert and one for a screw, filled 15 % (W-86), and measures in the G-code how solid the ring round each
 * hole is on every layer, for several ways to ask for it. Bambu Studio gets a temporary folder for its settings, and nothing is printed.
 *
 *   node --import tsx tools/bambu/solid-round-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--picture folder]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFigureProject, type FigurePart, type PartInput } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { mechanicalDefaults } from '@charm-studio/defaults';
import { chosen, firstChoice, solidRound, type SolidZone } from '@charm-studio/document';
import { loadEngine } from '@charm-studio/mesh';

const args = process.argv.slice(2), arg = (name: string, or: string): string => { const i = args.indexOf(name); return i >= 0 ? args[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), picture = arg('--picture', '');
const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(basic, basic.colours[0]!)];
const { Manifold: M } = await loadEngine();
const W = 50, D = 25, H = 16, zones = (['M3', 'M4'] as const).map((size, i): SolidZone => ({ ...solidRound(chosen(firstChoice('insert'), { size }))!, at: [i ? 12 : -12, 0, H], n: [0, 0, 1] }));
const body = zones.reduce((b, z) => b.subtract(M.cylinder(z.depthMm! + 1, z.holeMm / 2, z.holeMm / 2, 64).translate([z.at[0], z.at[1], H - z.depthMm!])), M.cube([W, D, H], true).translate([0, 0, H / 2]));
const g = body.getMesh(), mesh = { positions: Float64Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) };

interface Line { a: [number, number]; b: [number, number]; mm3: number; wide: number; kind: string }
/** Every printed line, by the height of its layer. */
function linesOf(text: string): Map<number, Line[]> {
  const out = new Map<number, Line[]>(), area = Math.PI * 0.875 ** 2;
  let z = 0, x = 0, y = 0, kind = '', high = 0.2;
  for (const l of text.split('\n')) {
    if (l.startsWith('; FEATURE: ')) kind = l.slice(11).trim();
    else if (l.startsWith('; Z_HEIGHT: ')) z = Number(l.slice(12));
    else if (l.startsWith('; LAYER_HEIGHT: ')) high = Number(l.slice(16));
    if (!/^G[123] /.test(l)) continue;
    const v = (k: string): number | null => { const m = new RegExp(` ${k}(-?[\\d.]+)`).exec(l); return m ? Number(m[1]) : null; }, e = v('E'), nx = v('X') ?? x, ny = v('Y') ?? y, long = Math.hypot(nx - x, ny - y);
    if (e !== null && e > 0 && long > 0 && z > 0) { const i = v('I'), j = v('J'); let from: [number, number] = [x, y]; const points: [number, number][] = [];
      if (/^G[23]/.test(l) && i !== null && j !== null) {
        // An arc, in short straight pieces.
        const cx = x + i, cy = y + j, r = Math.hypot(i, j), a0 = Math.atan2(y - cy, x - cx); let turn = Math.atan2(ny - cy, nx - cx) - a0; const left = l.startsWith('G3');
        if (left && turn <= 0) turn += 2 * Math.PI; if (!left && turn >= 0) turn -= 2 * Math.PI;
        const n = Math.max(2, Math.ceil((Math.abs(turn) * r) / 0.2)); for (let k = 1; k <= n; k++) points.push([cx + r * Math.cos(a0 + (turn * k) / n), cy + r * Math.sin(a0 + (turn * k) / n)]);
      } else points.push([nx, ny]);
      const total = points.reduce((s, q, k) => s + Math.hypot(q[0] - (points[k - 1] ?? from)[0], q[1] - (points[k - 1] ?? from)[1]), 0);
      for (const q of points) { const d = Math.hypot(q[0] - from[0], q[1] - from[1]), mm3 = (e * area * d) / total; if (d > 0) { const list = out.get(z) ?? []; list.push({ a: from, b: q, mm3, wide: mm3 / d / high, kind }); out.set(z, list); } from = q; }
    }
    x = nx; y = ny;
  }
  return out;
}
/** How much of a ring is covered by lines on a layer, 0 to 1, by points in it. */
function covered(lines: readonly Line[], cx: number, cy: number, from: number, to: number): number {
  let hit = 0, all = 0;
  for (let u = -to; u <= to; u += 0.15) for (let v = -to; v <= to; v += 0.15) {
    const r = Math.hypot(u, v); if (r < from || r > to) continue;
    all++;
    const px = cx + u, py = cy + v;
    // Lines lie a hair apart in the plan of the slicer: their real width is a little more than what they fill.
    if (lines.some(({ a, b, wide }) => { const dx = b[0] - a[0], dy = b[1] - a[1], s = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + s * dx - px, a[1] + s * dy - py) <= wide / 2 + 0.05; })) hit++;
  }
  return hit / all;
}
type Settings = PartInput['settings'];
function slice(name: string, settings: Settings | null): void {
  // The app has one way; the others are only tried here.
  (mechanicalDefaults as { solid: object }).solid = { ...mechanicalDefaults.solid, settings: settings ?? {}, walls: Number(settings?.wall_loops ?? 0) };
  const part: FigurePart = { name: 'Block', filament: 1, ...mesh, own: { sparse_infill_density: '15%' }, ...(settings && { solid: zones }) };
  const r = buildFigureProject({ title: 'check', estimate: true, catalog, presets, printerId, filaments, parts: [part] });
  if (!r.ok) { console.log(name, r.issues.map((i) => i.message).join('; ')); return; }
  const folder = mkdtempSync(join(tmpdir(), 'charm-solid-'));
  try {
    for (const d of ['data', 'out', 'tmp']) mkdirSync(join(folder, d));
    writeFileSync(join(folder, 'in.3mf'), r.bytes);
    spawnSync(exe, ['--datadir', join(folder, 'data'), '--outputdir', join(folder, 'out'), '--slice', '0', join(folder, 'in.3mf')], { cwd: folder, windowsHide: true, stdio: 'ignore', timeout: 300_000, env: { ...process.env, TEMP: join(folder, 'tmp'), TMP: join(folder, 'tmp') } });
    const code = readdirSync(join(folder, 'out')).filter((n) => n.endsWith('.gcode')).map((n) => readFileSync(join(folder, 'out', n), 'utf8')).join('\n');
    if (!code) { console.log(name, 'no G-code', readFileSync(join(folder, 'out', 'result.json'), 'utf8').slice(0, 300)); return; }
    const layers = linesOf(code), solidKinds = ['Outer wall', 'Inner wall', 'Sparse infill', 'Internal solid infill', 'Top surface', 'Bottom surface', 'Bridge', 'Internal Bridge', 'Gap infill', 'Overhang wall', 'Floating vertical shell'];
    const outer = [...layers.values()].flat().filter((l) => l.kind === 'Outer wall').flatMap((l) => [l.a, l.b]), cx = (Math.min(...outer.map((q) => q[0])) + Math.max(...outer.map((q) => q[0]))) / 2, cy = (Math.min(...outer.map((q) => q[1])) + Math.max(...outer.map((q) => q[1]))) / 2;
    const said = zones.map((z, k) => {
      const deep = [...layers].filter(([h]) => h <= H + 0.01 && h >= H - z.depthMm! + 0.2).map(([h, l]) => ({ h, share: covered(l.filter((q) => solidKinds.includes(q.kind)), cx + z.at[0], cy + z.at[1], z.holeMm / 2 + 0.05, z.wideMm / 2 - 0.3) }));
      const under = [...layers].filter(([h]) => h < H - z.depthMm! && h > H - z.depthMm! - 1.0).map(([, l]) => covered(l.filter((q) => solidKinds.includes(q.kind)), cx + z.at[0], cy + z.at[1], 0, z.wideMm / 2 - 0.3));
      const away = [...layers].filter(([h]) => h > 3 && h < H - 3).map(([, l]) => covered(l.filter((q) => solidKinds.includes(q.kind)), cx + z.at[0], cy + z.at[1], z.wideMm / 2 + 1, z.wideMm / 2 + 2.5));
      const low = deep.reduce((a, b) => (b.share < a.share ? b : a)), pc = (v: number): string => `${Math.round(100 * v)} %`, mean = (l: number[]): number => l.reduce((s, v) => s + v, 0) / l.length;
      return `${k ? 'M4' : 'M3'}: ring ${pc(mean(deep.map((d) => d.share)))}, least ${pc(low.share)} at ${low.h}; under it ${pc(mean(under))}, least ${pc(Math.min(...under))}; elsewhere ${pc(mean(away))}`;
    });
    const time = /total estimated time: ([^\n;]+)/.exec(code)?.[1], grams = /; total filament weight \[g\] : ([\d.,]+)/.exec(code)?.[1];
    console.log(`${name} (${time}, ${grams} g; worked out by the app: ${Math.round(r.estimate![0]!.seconds / 6) / 10} min, ${Math.round(100 * r.estimate![0]!.grams) / 100} g)\n  ${said.join('\n  ')}`);
    if (picture) {
      const h = [...layers.keys()].reduce((a, b) => (Math.abs(b - (H - 4)) < Math.abs(a - (H - 4)) ? b : a)), S = 16, colour: Record<string, string> = { 'Outer wall': '#d9822b', 'Inner wall': '#e8b64c', 'Sparse infill': '#7f8c9b', 'Internal solid infill': '#8a5cc2' };
      const at = ([x, y]: [number, number]): string => `${((x - cx + W / 2 + 1) * S).toFixed(1)},${((cy - y + D / 2 + 1) * S).toFixed(1)}`;
      mkdirSync(picture, { recursive: true });
      writeFileSync(join(picture, `${name.replace(/\W+/g, '-')}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${(W + 2) * S}" height="${(D + 2) * S + 40}"><rect width="100%" height="100%" fill="#fff"/><g transform="translate(0,40)" stroke-linecap="round">${layers.get(h)!.map((l) => `<path d="M${at(l.a)}L${at(l.b)}" stroke="${colour[l.kind] ?? '#444'}" stroke-width="${(l.wide * S * 0.92).toFixed(1)}"/>`).join('')}</g><text x="16" y="28" font-family="sans-serif" font-size="22">${name}, layer at ${h} mm</text></svg>`);
    }
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
const full = { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' }, only = arg('--only', '');
for (const [name, s] of [['nothing', null], ['filling 100 % zig-zag', full], ['filling 100 % concentric', { ...full, sparse_infill_pattern: 'concentric' }], ['six walls', { wall_loops: '6' }], ['six walls and 100 %', { ...full, wall_loops: '6' }]] as [string, Settings | null][]) if (!only || name.includes(only)) slice(name, s);

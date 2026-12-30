/** For checks that measure in the G-code: slices a file with Bambu Studio in a folder of its own, reads the printed lines, and says how much of a ring they cover. Nothing is printed. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The G-code of every plate, or what went wrong. */
export function sliced(bytes: Uint8Array, studio = 'C:/Program Files/Bambu Studio'): string[] | string {
  const folder = mkdtempSync(join(tmpdir(), 'charm-slice-'));
  try {
    for (const d of ['data', 'out', 'tmp']) mkdirSync(join(folder, d));
    writeFileSync(join(folder, 'in.3mf'), bytes);
    spawnSync(join(studio, 'bambu-studio.exe'), ['--datadir', join(folder, 'data'), '--outputdir', join(folder, 'out'), '--slice', '0', join(folder, 'in.3mf')], { cwd: folder, windowsHide: true, stdio: 'ignore', timeout: 300_000, env: { ...process.env, TEMP: join(folder, 'tmp'), TMP: join(folder, 'tmp') } });
    const made = readdirSync(join(folder, 'out')).filter((n) => n.endsWith('.gcode')).sort().map((n) => readFileSync(join(folder, 'out', n), 'utf8'));
    return made.length ? made : `no G-code: ${readFileSync(join(folder, 'out', 'result.json'), 'utf8').slice(0, 300)}`;
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
/** What the slicer says about time and filament. */
export const saysOf = (code: string): { time: string; grams: number } => ({ time: /total estimated time: ([^\n;]+)/.exec(code)?.[1] ?? '?', grams: Number(/; total filament weight \[g\] : ([\d.]+)/.exec(code)?.[1] ?? 0) });

export interface Line { a: [number, number]; b: [number, number]; mm3: number; wide: number; kind: string }
/** Every printed line, by the height of its layer. */
export function linesOf(text: string): Map<number, Line[]> {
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
export function covered(lines: readonly Line[], cx: number, cy: number, from: number, to: number): number {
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
/** What is plastic of the part, not brim, support or purge. */
const PART = new Set(['Outer wall', 'Inner wall', 'Sparse infill', 'Internal solid infill', 'Top surface', 'Bottom surface', 'Bridge', 'Internal Bridge', 'Gap infill', 'Overhang wall', 'Floating vertical shell']);
export interface Ring { at: readonly [number, number]; /** Radius of the hole and of the ring. */ hole: number; out: number; /** Height of the mouth and of the bottom of the hole. */ top: number; low: number }
/** How solid the ring is on each layer of the hole, just under the hole, and a little beside the ring. */
export function ringOf(layers: Map<number, Line[]>, { at: [x, y], hole, out, top, low }: Ring): { deep: { h: number; share: number }[]; under: number[]; away: number[] } {
  const on = (lo: number, hi: number, from: number, to: number): { h: number; share: number }[] => [...layers].filter(([h]) => h >= lo && h <= hi).map(([h, l]) => ({ h, share: covered(l.filter((q) => PART.has(q.kind)), x, y, from, to) }));
  return { deep: on(low + 0.2, top + 0.01, hole + 0.05, out - 0.3), under: on(low - 1 + 1e-6, low - 1e-6, 0, out - 0.3).map((q) => q.share), away: on(3.01, top - 3.01, out + 1, out + 2.5).map((q) => q.share) };
}
const COLOUR: Record<string, string> = { 'Outer wall': '#d9822b', 'Inner wall': '#e8b64c', 'Sparse infill': '#7f8c9b', 'Internal solid infill': '#8a5cc2' };
/** The lines of one layer as a drawing, `[x0, y0, x1, y1]` of the plate, `px` for each mm. */
export function drawn(lines: readonly Line[], [x0, y0, x1, y1]: readonly [number, number, number, number], px = 16): { body: string; width: number; height: number } {
  const at = ([x, y]: [number, number]): string => `${((x - x0) * px).toFixed(1)},${((y1 - y) * px).toFixed(1)}`;
  return { width: (x1 - x0) * px, height: (y1 - y0) * px, body: `<g stroke-linecap="round">${lines.map((l) => `<path d="M${at(l.a)}L${at(l.b)}" stroke="${COLOUR[l.kind] ?? '#444'}" stroke-width="${(l.wide * px * 0.92).toFixed(1)}"/>`).join('')}</g>` };
}
/** The middle of everything with an outer wall, and how far it goes. */
export function boxOf(layers: Map<number, Line[]>): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const list of layers.values()) for (const l of list) if (l.kind === 'Outer wall') for (const [x, y] of [l.a, l.b]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

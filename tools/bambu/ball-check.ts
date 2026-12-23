/**
 * Whether the test piece for ball joints (CX-46, packages/mesh/src/ballJoint.ts) comes out of the installed Bambu Studio as it was drawn: with the
 * settings the app exports, support on. It reads the lines of the G-code, as wide as they are printed: how wide the ball and each socket are at the
 * middle of the ball and at the lips, and whether the slots between the lips stay open. What the printer makes of the lines needs a print.
 *
 *   node --import tsx tools/bambu/ball-check.ts [--studio "C:/Program Files/Bambu Studio"] [--printer N2S] [--filament PLA|PETG]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { ballDefaults } from '@charm-studio/defaults';
import { ballLip, ballTestPiece, loadEngine, type Vec3 } from '@charm-studio/mesh';

const arg = (name: string, or: string): string => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1]! : or; };
const exe = join(arg('--studio', 'C:/Program Files/Bambu Studio'), 'bambu-studio.exe'), printerId = arg('--printer', 'N2S'), kind = arg('--filament', 'PLA') as 'PLA' | 'PETG', out = resolve('tools/bambu/out/ball', `${printerId}-${kind}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const { sizes, test } = ballDefaults, f = ballDefaults.filaments[kind], piece = ballTestPiece(await loadEngine(), f, test, sizes), r = test.ballMm / 2;
const filament = catalog.filaments.find((q) => q.name === (kind === 'PLA' ? 'Bambu PLA Basic' : 'Bambu PETG HF'))!;
const built = buildFigureProject({ title: 'Ball joint test', catalog, presets, printerId, filaments: [slotFor(filament, filament.colours[0]!)], parts: [{ name: 'Ball joint test', filament: 1, positions: [...piece.mesh.positions], indices: [...piece.mesh.indices] }] });
if (!built.ok) throw new Error(built.issues.map((i) => i.message).join('; '));
const z = unzipSync(built.bytes), model = strFromU8(z['3D/3dmodel.model']!), object = strFromU8(z[Object.keys(z).find((k) => /3D\/Objects\/.*\.model$/.test(k))!]!), move = /transform="1 0 0 0 1 0 0 0 1 ([-0-9.]+) ([-0-9.]+) ([-0-9.]+)" printable/.exec(model)!;
const low = (k: string): number => [...object.matchAll(new RegExp(` ${k}="([-0-9.]+)"`, 'g'))].reduce((m, v) => Math.min(m, Number(v[1])), Infinity), mine = (k: number): number => piece.mesh.positions.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity);
const shift: Vec3 = [Number(move[1]) + low('x') - mine(0), Number(move[2]) + low('y') - mine(1), 0], file = join(out, 'in.3mf');
writeFileSync(file, built.bytes);
await new Promise((done) => spawn(exe, ['--outputdir', out, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: out, stdio: 'ignore' }).on('exit', done));
if (!existsSync(join(out, 'sliced.3mf'))) throw new Error(`Not sliced. ${existsSync(join(out, 'result.json')) ? readFileSync(join(out, 'result.json'), 'utf8').slice(0, 400) : ''}`);
const sliced = unzipSync(readFileSync(join(out, 'sliced.3mf'))), code = strFromU8(sliced['Metadata/plate_1.gcode']!), info = strFromU8(sliced['Metadata/slice_info.config']!);
writeFileSync(join(out, 'plate.gcode'), code);
writeFileSync(join(out, 'places.json'), JSON.stringify({ shift, sockets: piece.sockets, ball: piece.ball, r }));

interface Line { z: number; ax: number; ay: number; bx: number; by: number; wide: number }
const lines: Line[] = [];
let x = 0, y = 0, height = 0, wide = 0.42, feature = '';
for (const l of code.split('\n')) {
  if (l.startsWith('; FEATURE:')) feature = l.slice(10).trim();
  else if (l.startsWith('; LINE_WIDTH:')) wide = Number(l.slice(13));
  else if (l.startsWith('; Z_HEIGHT:')) height = Number(l.slice(11));
  const m = /^G([123]) /.exec(l);
  if (!m) continue;
  const at = (k: string): number | null => { const v = new RegExp(` ${k}([-0-9.]+)`).exec(l); return v ? Number(v[1]) : null; }, X = at('X') ?? x, Y = at('Y') ?? y, E = at('E') ?? 0, prints = E > 0 && (X !== x || Y !== y) && feature !== '' && !/custom|support|brim|skirt/i.test(feature);
  if (prints && m[1] === '1') lines.push({ z: height, ax: x, ay: y, bx: X, by: Y, wide });
  else if (prints) {
    // An arc, as a row of short lines.
    const cx = x + (at('I') ?? 0), cy = y + (at('J') ?? 0), ra = Math.hypot(x - cx, y - cy), from = Math.atan2(y - cy, x - cx), turn = m[1] === '3' ? 1 : -1, sweep = ((turn * (Math.atan2(Y - cy, X - cx) - from)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI, n = Math.max(2, Math.ceil(sweep / 0.05));
    let px = x, py = y;
    for (let i = 1; i <= n; i++) { const a = from + (turn * sweep * i) / n, qx = cx + ra * Math.cos(a), qy = cy + ra * Math.sin(a); lines.push({ z: height, ax: px, ay: py, bx: qx, by: qy, wide }); px = qx; py = qy; }
  }
  x = X;
  y = Y;
}
const heights = [...new Set(lines.map((l) => l.z))].sort((a, b) => a - b), layerAt = (h: number): Line[] => { const at = heights.find((q) => q >= h - 1e-6) ?? heights.at(-1)!; return lines.filter((l) => l.z === at); };
const printed = (list: readonly Line[], px: number, py: number): boolean => list.some((l) => { const dx = l.bx - l.ax, dy = l.by - l.ay, t = Math.max(0, Math.min(1, ((px - l.ax) * dx + (py - l.ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - l.ax - t * dx, py - l.ay - t * dy) <= l.wide / 2; });
/** From the middle outwards at many angles: how far out the first line starts, or the last one ends. */
const edge = (list: readonly Line[], [cx, cy]: Vec3, last: boolean): number[] => Array.from({ length: 120 }, (_, i) => { const a = (i * Math.PI) / 60, near = list.filter((l) => Math.hypot(l.ax - cx, l.ay - cy) < r + 3); let got = NaN; for (let d = last ? r + 2 : 0.5; last ? d > 0 : d < r + 0.9; d += last ? -0.01 : 0.01) if (printed(near, cx + d * Math.cos(a), cy + d * Math.sin(a))) { got = d; break; } return got; });
const middle = (l: number[]): number => { const s = l.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b); return s[s.length >> 1]!; }, moved = (p: Vec3): Vec3 => [p[0] + shift[0], p[1] + shift[1], p[2]];
const ball = moved(piece.ball);
console.log(`${kind}: ${[...info.matchAll(/used_g="([0-9.]+)"/g)].reduce((a, m) => a + Number(m[1]), 0).toFixed(1)} g, ${(Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60).toFixed(0)} min, ${heights.length} layers; support ${/FEATURE: Support/.test(code) ? 'YES' : 'none'}; brim ${/FEATURE: Brim/.test(code) ? 'yes' : 'no'}`);
console.log(`ball: ${(2 * middle(edge(layerAt(ball[2]), ball, true))).toFixed(2)} mm across its middle (drawn ${2 * r})`);
for (const s of piece.sockets) {
  const at = moved(s.at), lip = ballLip(test.ballMm, { ...f, roomMm: s.roomMm }, sizes), R = r + s.roomMm, rim = R * Math.sin((lip.gripDeg * Math.PI) / 180), list = layerAt(at[2]), ring = Array.from({ length: 720 }, (_, i) => printed(list, at[0] + (R + sizes.lipMm / 2) * Math.cos((i * Math.PI) / 360), at[1] + (R + sizes.lipMm / 2) * Math.sin((i * Math.PI) / 360)));
  const slots = ring.filter((v, i) => v && !ring[(i + 1) % ring.length]).length, narrow = Math.min(...[-0.2, 0, 0.2].map((d) => middle(edge(layerAt(at[2] + rim + d), at, false))));
  console.log(`socket ${s.roomMm.toFixed(2)}: ${(2 * middle(edge(list, at, false))).toFixed(2)} mm across its middle (drawn ${(2 * R).toFixed(2)}), ${(2 * narrow).toFixed(2)} at the lips (drawn ${(2 * (r - lip.undercutMm)).toFixed(2)}), ${slots} of ${sizes.slots} slots open`);
}

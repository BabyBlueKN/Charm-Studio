/**
 * The owner's three goals for a split, measured: filament, print time and support for a figure printed whole against the same figure
 * split by the 3D Splitter (clean split: hidden sides filled, a connector on each object that it stands on).
 *
 * The figures are made here (a body that stands on a flat base; one with a dome on its front and a tail with a pointed end, one with
 * two arms held out): no likeness of anything.
 * Each part is laid the way the app proposes (on its connector, or the best way up), and every set is sliced by the installed Bambu
 * Studio with support on, and once more with support off to tell how much of the filament is support.
 *
 *   node --import tsx tools/bambu/split-compare.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { splitterDefaults } from '@charm-studio/defaults';
import { writeBinaryStl } from '@charm-studio/io';
import { bestWayUp, cleanSplit, connect, cutObject, laid, layDown, loadEngine, volume, wayOf, type CleanPart, type TriMesh, type Vec3 } from '@charm-studio/mesh';

const i = process.argv.indexOf('--studio');
const exe = join(i > 0 ? process.argv[i + 1]! : 'C:/Program Files/Bambu Studio', 'bambu-studio.exe');
const out = resolve('tools/bambu/out/split-compare');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const engine = await loadEngine();
type Local = TriMesh & { source: Int32Array };
const M = engine.Manifold;
const body = (): typeof M.prototype => M.sphere(25, 96).subtract(M.cube([80, 80, 20], true).translate([0, 0, -30]));
const outside = (c: Vec3): boolean => Math.hypot(...c) > 25.03;
/** Each figure with what is split off it, one object after the other. */
const figures: { name: string; solid: typeof M.prototype; objects: { name: string; is: (c: Vec3) => boolean }[] }[] = [
  {
    name: 'dome and tail',
    solid: body().add(M.sphere(9, 64).translate([27, 0, 6])).add(M.cylinder(20, 4, 4, 48).rotate([0, -90, 0]).translate([-18, 0, 2])).add(M.cylinder(12, 4, 0.4, 48).rotate([0, -90, 0]).translate([-38, 0, 2])),
    objects: [{ name: 'dome', is: (c) => c[0] > 0 && outside(c) }, { name: 'tail', is: (c) => c[0] < 0 && outside(c) }],
  },
  {
    name: 'arms held out',
    solid: body().add(M.cylinder(34, 5, 5, 48).rotate([0, 90, 0]).translate([18, 0, 6])).add(M.sphere(5, 48).translate([52, 0, 6])).add(M.cylinder(34, 5, 5, 48).rotate([0, -90, 0]).translate([-18, 0, 6])).add(M.sphere(5, 48).translate([-52, 0, 6])),
    objects: [{ name: 'left arm', is: (c) => c[0] > 0 && outside(c) }, { name: 'right arm', is: (c) => c[0] < 0 && outside(c) }],
  },
];
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));
const sizes = { fill: true, kind: 'auto' as const, gapMm: splitterDefaults.pegs.gapMm, endGapMm: splitterDefaults.pegs.endGapMm, aroundMm: splitterDefaults.repair.aroundMm, widthsMm: splitterDefaults.pegs.widthsMm, overhangDeg: splitterDefaults.wayUp.overhangDeg };
const DENSITY = 1.24e-3; // g per mm3 of PLA, solid
const MACHINE = 'Bambu Lab A1 0.4 nozzle', PROCESS = '0.20mm Standard @BBL A1', FILAMENT = 'Bambu PLA Basic @BBL A1';
const preset = (kind: 'machine' | 'process' | 'filament', name: string, over: Record<string, string> = {}, as: string = kind): string => {
  const file = join(out, `${as}.json`);
  writeFileSync(file, JSON.stringify({ ...resolvePreset(bambuPresets, kind, name), ...over }, null, 1));
  return file;
};
const machine = preset('machine', MACHINE), filament = preset('filament', FILAMENT);
const process1 = { on: preset('process', PROCESS, { enable_support: '1', support_type: 'tree(auto)' }, 'process-support'), off: preset('process', PROCESS, { enable_support: '0' }, 'process-plain') };
function slice(label: string, files: string[], support: 'on' | 'off'): { grams: number; minutes: number } | null {
  const dir = join(out, `${label}-${support}`);
  mkdirSync(dir, { recursive: true });
  spawnSync(exe, ['--outputdir', dir, '--load-settings', `${machine};${process1[support]}`, '--load-filaments', filament, '--arrange', '1', '--orient', '0', '--slice', '0', '--export-3mf', 'sliced.3mf', ...files], { cwd: dir, timeout: 900_000 });
  const z = join(dir, 'sliced.3mf');
  if (!existsSync(z)) {
    const r = join(dir, 'result.json');
    console.log(`FAIL slice ${label} (${support}): ${existsSync(r) ? readFileSync(r, 'utf8').slice(0, 300) : 'no result'}`);
    return null;
  }
  const info = strFromU8(unzipSync(readFileSync(z), { filter: (f) => f.name === 'Metadata/slice_info.config' })['Metadata/slice_info.config']!);
  return { grams: Number(/key="weight" value="([0-9.]+)"/.exec(info)?.[1]), minutes: Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60 };
}
/** Laid on the plate the way the app proposes, as an STL; and what the app estimates for it. */
function lay(name: string, mesh: TriMesh, down: Vec3 | null): { file: string; supportMm3: number; volumeMm3: number } {
  const way = down ? wayOf(mesh, down, splitterDefaults.wayUp) : bestWayUp(mesh, splitterDefaults.wayUp).best, file = join(out, `${name.replace(/\W+/g, '-')}.stl`);
  writeFileSync(file, writeBinaryStl([{ positions: laid(mesh.positions, layDown(mesh.positions, way.down)), indices: mesh.indices }]));
  return { file, supportMm3: way.supportMm3, volumeMm3: volume(mesh) };
}
console.log(`Sliced with ${MACHINE}, ${PROCESS}, ${FILAMENT}, tree support where on. Estimates: space below overhangs as \`wayOf\` counts it; ${DENSITY * 1000} g/cm3 solid.`);

for (const f of figures) {
  const q = f.solid.refineToLength(1.5).getMesh(), whole: Local = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), tag = f.name.replace(/\W+/g, '-');
  const t0 = performance.now(), parts: { name: string; part: CleanPart }[] = [];
  let rest = whole;
  for (const o of f.objects) {
    const made = cleanSplit(engine, rest, cutObject(engine, rest, pick(rest, o.is)).parts, sizes);
    if (made.failed) throw new Error(`${f.name}: the split failed: ${made.failed}`);
    parts.push({ name: o.name, part: made.parts.find((p) => p.chosen)! });
    rest = made.parts.find((p) => !p.chosen)!.mesh;
    if (o === f.objects.at(-1)) parts.push({ name: 'body', part: made.parts.find((p) => !p.chosen)! });
  }
  const seconds = (performance.now() - t0) / 1000;
  const one = lay(`${tag}-whole`, whole, null), many = parts.map(({ name, part }) => ({ name, connector: part.connectors[0]?.kind ?? null, ...lay(`${tag}-${name}`, part.mesh, part.connectors[0]?.down ?? null) }));
  const sum = (of: (p: (typeof many)[number]) => number): number => many.reduce((s, p) => s + of(p), 0);
  console.log(`\n${f.name} (${whole.indices.length / 3} triangles, split in ${seconds.toFixed(1)} s)`);
  console.log(`  estimate, whole: ${(one.volumeMm3 / 1000).toFixed(1)} cm3, support ${(one.supportMm3 / 1000).toFixed(2)} cm3`);
  console.log(`  estimate, parts: ${(sum((p) => p.volumeMm3) / 1000).toFixed(1)} cm3, support ${(sum((p) => p.supportMm3) / 1000).toFixed(2)} cm3 (${many.map((p) => `${p.name} ${(p.supportMm3 / 1000).toFixed(2)}${p.connector ? `, ${p.connector}` : ''}`).join('; ')})`);
  if (!existsSync(exe)) {
    console.log(`  NOT RUN slice: no Bambu Studio at ${exe}`);
    continue;
  }
  const got = ([['whole', [one.file]], ['parts', many.map((p) => p.file)]] as const).map(([label, files]) => ({ label, on: slice(`${tag}-${label}`, [...files], 'on'), off: slice(`${tag}-${label}`, [...files], 'off') }));
  for (const g of got) if (g.on && g.off) console.log(`  sliced, ${g.label}: ${g.on.grams.toFixed(1)} g, ${g.on.minutes.toFixed(0)} min; of that support ${(g.on.grams - g.off.grams).toFixed(1)} g, ${(g.on.minutes - g.off.minutes).toFixed(0)} min`);
  const [w, p] = got;
  if (w?.on && p?.on) console.log(`  split against whole: ${(p.on.grams - w.on.grams).toFixed(1)} g (${((100 * (p.on.grams - w.on.grams)) / w.on.grams).toFixed(0)} %), ${(p.on.minutes - w.on.minutes).toFixed(0)} min (${((100 * (p.on.minutes - w.on.minutes)) / w.on.minutes).toFixed(0)} %)`);
}

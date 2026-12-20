/**
 * Benchmark files for the 3D Splitter's clean split: two toys made here from plain shapes (a snow buddy and a spotted beetle; no
 * likeness of any existing character), each written whole and split as a 3MF, and both sliced by the installed Bambu Studio with
 * support on and off. Every part of the split file lies the way the app proposes: on its connector, or its best way up.
 *
 *   node --import tsx tools/bambu/split-benchmark.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Manifold } from 'manifold-3d';
import { resolvePreset } from '@charm-studio/catalog';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { splitterDefaults } from '@charm-studio/defaults';
import { bestWayUp, checkMesh, cleanSplit, connect, cutObject, laid, layDown, loadEngine, MeshError, volume, wayOf, type TriMesh, type Vec3 } from '@charm-studio/mesh';

const i = process.argv.indexOf('--studio');
const exe = join(i > 0 ? process.argv[i + 1]! : 'C:/Program Files/Bambu Studio', 'bambu-studio.exe');
const out = resolve('tools/bambu/out/split-benchmark');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const engine = await loadEngine(), M = engine.Manifold;
type Local = TriMesh & { source: Int32Array };
const sizes = { fill: true, kind: 'auto' as const, gapMm: splitterDefaults.pegs.gapMm, endGapMm: splitterDefaults.pegs.endGapMm, aroundMm: splitterDefaults.repair.aroundMm, widthsMm: splitterDefaults.pegs.widthsMm, overhangDeg: splitterDefaults.wayUp.overhangDeg, ...splitterDefaults.clean.sizes };
const ball = (r: number, at: Vec3, by: Vec3 = [1, 1, 1]): Manifold => M.sphere(1, 96).scale(by.map((s) => s * r) as Vec3).translate(at);
/** Outside a ball that was stretched: more than `by` beyond its skin, roughly. */
const beyond = (c: Vec3, r: number, at: Vec3, by: Vec3 = [1, 1, 1], more = 0.03): boolean => Math.hypot(...c.map((q, k) => (q - at[k]!) / (r * by[k]!))) > 1 + more / (r * Math.min(...by));
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as Vec3;
const pick = (m: TriMesh, yes: (c: Vec3) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));

interface Feature { name: string; colour: string; of: string; is: (c: Vec3) => boolean }
interface Toy { name: string; solid: Manifold; colour: string; features: Feature[] }

/* A snow buddy: two balls, arms held out, a pointed nose, button eyes, a hat, and a long patch down its front. */
const lower: [number, Vec3] = [22, [0, 0, 0]], upper: [number, Vec3] = [14, [0, 0, 30]];
const main = (c: Vec3): boolean => beyond(c, ...lower) && beyond(c, ...upper);
const arm = (side: 1 | -1): Manifold => M.cylinder(26, 3.4, 3.4, 40).add(M.sphere(3.4, 40).translate([0, 0, 26])).rotate([0, side * 70, 0]).translate([side * 17, 0, 6]);
const snow: Toy = {
  name: 'snow-buddy', colour: '#F2F2F2',
  solid: ball(...lower).subtract(M.cube([80, 80, 20], true).translate([0, 0, -27])).add(ball(...upper))
    .add(arm(1)).add(arm(-1))
    .add(M.cylinder(11, 3, 0.4, 40).rotate([90, 0, 0]).translate([0, -12.5, 30]))
    .add(ball(2.4, [-5, -12.4, 35])).add(ball(2.4, [5, -12.4, 35]))
    .add(M.cylinder(1.6, 13, 13, 64).translate([0, 0, 40.5])).add(M.cylinder(9, 8, 7.5, 64).translate([0, 0, 42]))
    .add(ball(22, [0, -1.2, 0]).intersect(M.cube([7, 40, 26], true).translate([0, -20, 1]))),
  features: [
    { name: 'hat', colour: '#30343C', of: 'body', is: (c) => c[2] > 40.45 && beyond(c, ...upper) },
    { name: 'left arm', colour: '#8A5A3C', of: 'body', is: (c) => c[0] > 0 && c[2] < 28 && Math.abs(c[1]) < 4 && c[0] > 12 && main(c) },
    { name: 'right arm', colour: '#8A5A3C', of: 'body', is: (c) => c[0] < 0 && c[2] < 28 && Math.abs(c[1]) < 4 && c[0] < -12 && main(c) },
    { name: 'nose', colour: '#F08A24', of: 'body', is: (c) => c[1] < -10 && Math.hypot(c[0], c[2] - 30) < 3.2 && main(c) },
    { name: 'eyes', colour: '#202020', of: 'body', is: (c) => c[1] < -10 && c[2] > 32.4 && c[2] < 37.6 && Math.abs(Math.abs(c[0]) - 5) < 2.6 && main(c) },
    { name: 'front patch', colour: '#D94A4A', of: 'body', is: (c) => c[1] < 0 && Math.abs(c[0]) < 3.6 && c[2] > -12.1 && c[2] < 14.1 && main(c) },
  ],
};

/* A spotted beetle: a low body, a rim around its back, a domed shell with raised spots, and a round head. */
const low: [number, Vec3, Vec3] = [1, [0, 0, 0], [26, 20, 10]], rim: [number, Vec3, Vec3] = [1, [0, 0, 6], [29, 23, 2]], dome: [number, Vec3, Vec3] = [1, [0, 0, 6], [25, 19, 14]];
const spots: Vec3[] = [[-12, -8, 0], [-12, 8, 0], [0, -10, 0], [0, 10, 0], [12, -7, 0], [12, 7, 0]].map(([x, y]): Vec3 => [x!, y!, 6 + 14 * Math.sqrt(1 - (x! / 25) ** 2 - (y! / 19) ** 2)]);
const head = (c: Vec3): boolean => Math.hypot(c[0] - 29, c[1], c[2] - 1) < 8.2 && beyond(c, ...low) && beyond(c, ...rim) && beyond(c, ...dome);
const beetle: Toy = {
  name: 'spotted-beetle', colour: '#3A3A40',
  solid: ball(...low).subtract(M.cube([80, 80, 20], true).translate([0, 0, -14])).add(ball(...rim))
    .add(ball(...dome).subtract(M.cube([80, 80, 40], true).translate([0, 0, -14])))
    .add(spots.reduce((s, at) => s.add(ball(3.4, at, [1, 1, 0.5])), M.sphere(0.001)))
    .add(ball(8, [29, 0, 1])),
  features: [
    { name: 'head', colour: '#202024', of: 'body', is: head },
    { name: 'shell', colour: '#D8362E', of: 'body', is: (c) => c[2] > 6 && !head(c) && beyond(c, ...rim) },
    { name: 'spots', colour: '#18181C', of: 'shell', is: (c) => c[2] > 9 && beyond(c, ...dome, 0.03) },
    { name: 'rim', colour: '#F2E6C8', of: 'body', is: (c) => c[2] > 4 && beyond(c, ...low) && !head(c) },
  ],
};

/* ---- a plain 3MF: one object for each part, each with its name and colour ---- */
interface Placed { name: string; colour: string; mesh: TriMesh; at: Vec3 }
function write3mf(file: string, parts: readonly Placed[]): void {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const objects = parts.map((p, k) => {
    const v: string[] = [], t: string[] = [];
    for (let q = 0; q < p.mesh.positions.length; q += 3) v.push(`<vertex x="${p.mesh.positions[q]!.toFixed(4)}" y="${p.mesh.positions[q + 1]!.toFixed(4)}" z="${p.mesh.positions[q + 2]!.toFixed(4)}"/>`);
    for (let q = 0; q < p.mesh.indices.length; q += 3) t.push(`<triangle v1="${p.mesh.indices[q]}" v2="${p.mesh.indices[q + 1]}" v3="${p.mesh.indices[q + 2]}"/>`);
    return `<object id="${k + 2}" type="model" name="${esc(p.name)}" pid="1" pindex="${k}"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`;
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${parts.map((p) => `<base name="${esc(p.name)}" displaycolor="${p.colour}"/>`).join('')}</basematerials>${objects.join('')}</resources><build>${parts.map((p, k) => `<item objectid="${k + 2}" transform="1 0 0 0 1 0 0 0 1 ${p.at.map((q) => q.toFixed(3)).join(' ')}"/>`).join('')}</build></model>`;
  writeFileSync(file, zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model),
  }));
}
/** Each part the way it prints, side by side around the middle of a plate of 256 mm. */
function plate(parts: readonly { name: string; colour: string; mesh: TriMesh; down: Vec3 }[]): Placed[] {
  const flat = parts.map((p) => {
    const how = layDown(p.mesh.positions, p.down);
    return { ...p, mesh: { positions: laid(p.mesh.positions, how), indices: p.mesh.indices }, size: how.size };
  });
  const rows: (typeof flat)[] = [[]];
  let wide = 0;
  for (const p of [...flat].sort((a, b) => b.size[1] - a.size[1])) {
    if (wide + p.size[0] > 200 && rows.at(-1)!.length) {
      rows.push([]);
      wide = 0;
    }
    rows.at(-1)!.push(p);
    wide += p.size[0] + 6;
  }
  const deep = rows.reduce((s, r) => s + Math.max(...r.map((p) => p.size[1])) + 6, -6), placed: Placed[] = [];
  let y = 128 - deep / 2;
  for (const r of rows) {
    let x = 128 - (r.reduce((s, p) => s + p.size[0] + 6, -6)) / 2;
    for (const p of r) {
      let lo: Vec3 = [Infinity, Infinity, Infinity];
      for (let q = 0; q < p.mesh.positions.length; q += 3) lo = lo.map((v, k) => Math.min(v, p.mesh.positions[q + k]!)) as Vec3;
      placed.push({ name: p.name, colour: p.colour, mesh: p.mesh, at: [x - lo[0], y - lo[1], -lo[2]] });
      x += p.size[0] + 6;
    }
    y += Math.max(...r.map((p) => p.size[1])) + 6;
  }
  return placed;
}

const MACHINE = 'Bambu Lab A1 0.4 nozzle', PROCESS = '0.20mm Standard @BBL A1', FILAMENT = 'Bambu PLA Basic @BBL A1';
const preset = (kind: 'machine' | 'process' | 'filament', name: string, over: Record<string, string> = {}, as: string = kind): string => {
  const file = join(out, `${as}.json`);
  writeFileSync(file, JSON.stringify({ ...resolvePreset(bambuPresets, kind, name), ...over }, null, 1));
  return file;
};
const machine = preset('machine', MACHINE), filament = preset('filament', FILAMENT);
const settings = { on: preset('process', PROCESS, { enable_support: '1', support_type: 'tree(auto)' }, 'process-support'), off: preset('process', PROCESS, { enable_support: '0' }, 'process-plain') };
function slice(label: string, file: string, support: 'on' | 'off'): { grams: number; minutes: number } | null {
  const dir = join(out, 'sliced', `${label}-${support}`);
  mkdirSync(dir, { recursive: true });
  spawnSync(exe, ['--outputdir', dir, '--load-settings', `${machine};${settings[support]}`, '--load-filaments', filament, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, timeout: 900_000 });
  const z = join(dir, 'sliced.3mf');
  if (!existsSync(z)) {
    const r = join(dir, 'result.json');
    console.log(`  FAIL slice ${label} (support ${support}): ${existsSync(r) ? readFileSync(r, 'utf8').slice(0, 300) : 'no result'}`);
    return null;
  }
  const info = strFromU8(unzipSync(readFileSync(z), { filter: (f) => f.name === 'Metadata/slice_info.config' })['Metadata/slice_info.config']!);
  return { grams: Number(/key="weight" value="([0-9.]+)"/.exec(info)?.[1]), minutes: Number(/key="prediction" value="([0-9.]+)"/.exec(info)?.[1]) / 60 };
}

console.log(`Sliced with ${MACHINE}, ${PROCESS}, ${FILAMENT}; tree support where on. Support estimates are the app's (space below overhangs).`);
for (const toy of [snow, beetle]) {
  const q = toy.solid.refineToLength(1.2).getMesh(), whole: Local = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
  const parts = new Map<string, { mesh: Local; colour: string; down: Vec3 | null; connector: string | null }>([['body', { mesh: whole, colour: toy.colour, down: null, connector: null }]]);
  console.log(`\n${toy.name} (${whole.indices.length / 3} triangles, ${(volume(whole) / 1000).toFixed(1)} cm3)`);
  const t0 = performance.now();
  for (const f of toy.features) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(f.name)) continue;
    const from = parts.get(f.of)!, chosen = pick(from.mesh, f.is), n = chosen.reduce((s, v) => s + v, 0);
    try {
      if (!n) throw new MeshError('bad-pick', 'nothing of it was found');
      const made = cleanSplit(engine, from.mesh, cutObject(engine, from.mesh, chosen).parts, sizes);
      if (made.failed) console.log(`  ${f.name}: split off, but not filled and connected: ${made.failed}`);
      // Every piece counts: more than one body of the object, and anything that came loose from the rest.
      const objects = made.parts.filter((p) => p.chosen), rests = made.parts.filter((p) => !p.chosen).sort((p, q) => q.volumeMm3 - p.volumeMm3);
      parts.set(f.of, { ...from, mesh: rests[0]!.mesh });
      rests.slice(1).forEach((p, k) => parts.set(`${f.of}, loose piece ${k + 1} (${f.name})`, { mesh: p.mesh, colour: from.colour, down: null, connector: null }));
      objects.forEach((object, k) => parts.set(objects.length > 1 ? `${f.name} ${k + 1}` : f.name, { mesh: object.mesh, colour: f.colour, down: object.down, connector: object.connectors.length ? `${object.connectors.length} × ${object.connectors[0]!.kind}` : `none (${object.why ?? 'not asked'})` }));
    } catch (e) {
      if (!(e instanceof MeshError)) throw e;
      console.log(`  ${f.name}: NOT SPLIT, it stays with the ${f.of}: ${e.message}`);
    }
  }
  console.log(`  split in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  const ways = [...parts].map(([name, p]) => {
    const way = p.down ? wayOf(p.mesh, p.down, splitterDefaults.wayUp) : bestWayUp(p.mesh, splitterDefaults.wayUp).best, health = checkMesh(engine, p.mesh);
    console.log(`  ${name}: ${(volume(p.mesh) / 1000).toFixed(2)} cm3, connector ${p.connector ?? '-'}, estimated support ${(way.supportMm3 / 1000).toFixed(2)} cm3${health.ready ? '' : ', NOT a closed solid'}`);
    return { name, colour: p.colour, mesh: p.mesh, down: way.down };
  });
  const sum = [...parts.values()].reduce((v, p) => v + volume(p.mesh), 0);
  console.log(`  all parts together: ${(sum / 1000).toFixed(2)} cm3 of ${(volume(whole) / 1000).toFixed(2)} cm3 whole`);
  const best = bestWayUp(whole, splitterDefaults.wayUp).best;
  console.log(`  whole, best way up: estimated support ${(best.supportMm3 / 1000).toFixed(2)} cm3`);
  const files = { whole: join(out, `${toy.name}-whole.3mf`), split: join(out, `${toy.name}-split.3mf`) };
  write3mf(files.whole, plate([{ name: toy.name, colour: toy.colour, mesh: whole, down: best.down }]));
  write3mf(files.split, plate(ways));
  if (!existsSync(exe) || process.env.NOSLICE) {
    console.log(`  NOT RUN slice: no Bambu Studio at ${exe}`);
    continue;
  }
  for (const label of ['whole', 'split'] as const) {
    const on = slice(`${toy.name}-${label}`, files[label], 'on'), off = slice(`${toy.name}-${label}`, files[label], 'off');
    if (on && off) console.log(`  sliced, ${label}: ${on.grams.toFixed(1)} g, ${on.minutes.toFixed(0)} min; of that support ${(on.grams - off.grams).toFixed(1)} g, ${(on.minutes - off.minutes).toFixed(0)} min`);
  }
}
console.log(`\nFiles: ${out}`);

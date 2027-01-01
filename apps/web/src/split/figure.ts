/** Where things are on a figure: which way it faces, its left and right, and what its areas of colour are (eyes, a mouth). Plain functions, without the worker around them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { cleanerOrder, edgeAlong, mostlyMade, sideOf, triangleArea, type ColourPart, type PartCandidate, type PullOrderSizes, type TriMesh, type Vec3, type WholeFigure } from '@charm-studio/mesh';

type Mesh = TriMesh;

/** Which way a figure faces (in the ground plane, z up) and the middle of its body: left and right are as it sees them (`sideOf`). */
export interface Frame { front: Vec3; centre: Vec3 }
export function limbName(kind: string, tip: Vec3, frame: Frame): string {
  const side = sideOf(tip, frame.centre, frame.front);
  return kind === 'arm' ? `${side} arm` : kind === 'leg' ? `${side} leg` : kind === 'ear' ? `${side} ear` : kind === 'head' ? 'Head' : kind === 'tail' ? 'Tail' : 'Part';
}
/** Of each area: the middle of its skin, the way it faces (its triangles added up, not of length 1) and its area. */
export function areaFacts(mesh: Mesh, areas: readonly { triangles: Uint8Array }[]): { mid: Vec3; n: Vec3; area: number }[] {
  return areas.map((c) => {
    const mid: Vec3 = [0, 0, 0], n: Vec3 = [0, 0, 0], p = mesh.positions;
    let area = 0;
    c.triangles.forEach((v, t) => {
      if (!v) return;
      const a = 3 * mesh.indices[3 * t]!, b = 3 * mesh.indices[3 * t + 1]!, d = 3 * mesh.indices[3 * t + 2]!, w = triangleArea(p, mesh.indices, t);
      area += w;
      for (let k = 0; k < 3; k++) mid[k]! += (w * (p[a + k]! + p[b + k]! + p[d + k]!)) / 3;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
      n[0] += uy * vz - uz * vy;
      n[1] += uz * vx - ux * vz;
      n[2] += ux * vy - uy * vx;
    });
    return { mid: mid.map((v) => v / (area || 1)) as Vec3, n, area };
  });
}
/** The lowest point and the height: of the figure a part was cut from, or of the mesh itself. */
const frameOf = (mesh: Mesh, cut?: WholeFigure | null): [number, number] => (cut ? [cut.low[2], cut.high[2] - cut.low[2]] : heightOf(mesh));
const heightOf = (mesh: Mesh): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) [lo, hi] = [Math.min(lo, mesh.positions[i]!), Math.max(hi, mesh.positions[i]!)];
  return [lo, hi - lo];
};
/**
 * The way a figure faces, from its eyes: two alike small areas side by side in its upper half that face the same way, sideways, across
 * the line between them. The best such pair, or undefined (then the shape decides, `findLimbs`).
 */
export function frontFromEyes(mesh: Mesh, areas: readonly { triangles: Uint8Array }[], total: number): Vec3 | undefined {
  const facts = areaFacts(mesh, areas), [zLo, tall] = heightOf(mesh);
  let best: { front: Vec3; across: number } | undefined;
  for (let i = 0; i < facts.length; i++) for (let j = i + 1; j < facts.length; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (Math.max(a.area, b.area) > 1.6 * Math.min(a.area, b.area) || a.area + b.area > 0.08 * total || Math.abs(a.mid[2] - b.mid[2]) > 0.1 * tall || Math.min(a.mid[2], b.mid[2]) < zLo + tall / 2) continue;
    const ua = Math.hypot(...a.n) || 1, ub = Math.hypot(...b.n) || 1, w: Vec3 = [a.n[0] / ua + b.n[0] / ub, a.n[1] / ua + b.n[1] / ub, 0], flat = Math.hypot(w[0], w[1]);
    // Both face sideways the same way, not up or down, and the line between them goes across that way.
    if (flat < 1 || (a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2]) / (ua * ub) < 0.3) continue;
    const front: Vec3 = [w[0] / flat, w[1] / flat, 0], d = [b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]], dl = Math.hypot(d[0]!, d[1]!) || 1, across = Math.abs((d[0]! * front[0] + d[1]! * front[1]) / dl);
    if (across < 0.35 && (!best || across < best.across)) best = { front, across };
  }
  return best?.front;
}
/**
 * Names areas of colour by where they are on the figure (`frame`): two alike, side by side on the front of the upper half, are the eyes. `cut`: the
 * figure these are one part of, for the heights: there an eye, a mouth and a belly have to be more certain (`nameOnCut` for the rest).
 */
export function nameAreas(mesh: Mesh, areas: PartCandidate[], frame: Frame, cut?: WholeFigure | null): void {
  const [zLo, tall] = frameOf(mesh, cut), sure = splitterDefaults.pick.cut, F = frame.front, L: Vec3 = [-F[1], F[0], 0], c = frame.centre;
  // Across (to the figure's left) and forward from the middle of its body.
  const facts = areaFacts(mesh, areas).map(({ mid, n, area }) => {
    const r = [mid[0] - c[0], mid[1] - c[1]];
    return { mid, area, x: r[0]! * L[0] + r[1]! * L[1], y: r[0]! * F[0] + r[1]! * F[1], front: n[0] * F[0] + n[1] * F[1] > 0.5 * Math.hypot(...n) };
  });
  const named = new Set<number>(areas.flatMap((a, i) => (a.name ? [i] : [])));
  let k = 0, skin = 0;
  for (let t = 0; t < mesh.indices.length / 3; t++) skin += triangleArea(mesh.positions, mesh.indices, t);
  // Two alike areas mirrored left and right are a pair. All that could be are looked at before any is taken: with a cheek as large as an eye
  // the first found could be the eye of one side and the cheek of the other.
  const could: { i: number; j: number; z: number; area: number; eyes: boolean; off: number }[] = [], S = splitterDefaults.partNames;
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (named.has(i) || named.has(j) || a.front !== b.front) continue;
    if (Math.max(a.area, b.area) > S.pairTimes * Math.min(a.area, b.area) || Math.abs(a.mid[2] - b.mid[2]) > S.pairLevel * tall || Math.abs(a.y - b.y) > S.pairLevel * tall) continue;
    // Eyes are small, close together, and on the front of the upper half: two hands held out are not. The middle of the body is known from its
    // limbs, so roughly: near it, a pair of eyes may lie a little to one side.
    const eyes = a.front && Math.min(a.mid[2], b.mid[2]) > zLo + tall / 2 && Math.max(a.area, b.area) < S.eyeShare * skin && Math.abs(a.x - b.x) < S.eyesApart * tall
      && !(cut && (Math.min(a.area, b.area) < sure.eyes.least * tall ** 2 || Math.min(a.y, b.y) < 0 || Math.min(a.mid[2], b.mid[2]) < zLo + sure.eyes.above * tall || Math.max(Math.abs(a.mid[2] - b.mid[2]), Math.abs(a.y - b.y)) > sure.eyes.level * tall));
    if (Math.abs(a.x + b.x) > (eyes ? S.eyesAside : S.pairAside) * Math.abs(a.x - b.x)) continue;
    // How far from a mirrored pair: not level, not of one size, not as far in front, not with the body in the middle; each up to about 1.
    const off = Math.abs(a.mid[2] - b.mid[2]) / (S.pairLevel * tall) + (Math.max(a.area, b.area) / Math.min(a.area, b.area) - 1) / (S.pairTimes - 1) + Math.abs(a.y - b.y) / (S.pairLevel * tall) + Math.abs(a.x + b.x) / (S.eyesAside * Math.abs(a.x - b.x));
    could.push({ i, j, z: (a.mid[2] + b.mid[2]) / 2, area: a.area + b.area, eyes, off });
  }
  const pairs = could.sort((a, b) => a.off - b.off).filter((q) => { if (named.has(q.i) || named.has(q.j)) return false; named.add(q.i).add(q.j); return true; });
  // One pair of them: the highest, but for one much smaller than another, such as the brows over the eyes.
  const small = pairs.filter((q) => q.eyes), large = Math.max(0, ...small.map((q) => q.area)), eyes = small.filter((q) => q.area >= S.browShare * large).sort((a, b) => b.z - a.z)[0];
  for (const q of pairs) {
    const n = ++k;
    for (const i of [q.i, q.j]) {
      const side = facts[i]!.x > 0 ? 'Left' : 'Right';
      areas[i]!.name = q === eyes ? `${side} eye` : `Part ${n}, ${side.toLowerCase()}`;
      areas[i]!.pair = `area ${n}`;
    }
  }
  // A small area alone in the middle of the front of the upper half, below the eyes, is the mouth.
  const most = Math.max(0.08 * facts.reduce((n, f) => n + f.area, 0), 0.03 * skin), wide = Math.max(...facts.map((f) => Math.abs(f.x))) || 1;
  const eyeZ = areas.flatMap((a, i) => (a.name?.endsWith(' eye') ? [facts[i]!.mid[2]] : []));
  let mouth = -1;
  facts.forEach((f, i) => {
    if (named.has(i) || !f.front || f.mid[2] < zLo + tall / 2 || Math.abs(f.x) > 0.15 * wide || f.area > most) return;
    if (eyeZ.length ? f.mid[2] > Math.min(...eyeZ) : cut) return;
    if (cut && f.area < sure.eyes.least * tall ** 2) return;
    if (mouth < 0 || f.area > facts[mouth]!.area) mouth = i;
  });
  if (mouth >= 0) { areas[mouth]!.name = 'Mouth'; named.add(mouth); }
  // A large one in the middle of the front, below the middle, is the belly, and what it goes on as under the body its underside.
  const reach = cut ? partFacts(mesh, areas, F) : [], isBelly = (i: number): boolean => { const q = reach[i]; return !q || (q.mid[2] > zLo + 0.2 * tall && facts[i]!.area > sure.belly.least * tall ** 2 && q.top - q.low > sure.belly.tall * (q.left - q.right)); };
  const belly = facts.findIndex((f, i) => !named.has(i) && f.front && f.area > 0.03 * skin && f.mid[2] < zLo + 0.6 * tall && Math.abs(f.x) < 0.1 * tall && isBelly(i));
  if (belly >= 0) {
    areas[belly]!.name = 'Belly';
    named.add(belly);
    const under = areas.findIndex((a, i) => !named.has(i) && a.whole !== undefined && a.whole === areas[belly]!.whole);
    if (under >= 0) { areas[under]!.name = 'Underside'; named.add(under); }
  }
  areas.forEach((a, i) => { if (!named.has(i)) a.name = `Part ${++k}`; });
}
/**
 * The names of a plan of one part of a cut figure, after `nameAreas`: what is not known for sure has its colour and its place on that part, as in
 * Click a part (`pickModel`). `near`: the triangle beyond each side of each; `rgb`: the colour of a triangle, null where a cut went.
 */
export function nameOnCut(mesh: Mesh, list: PartCandidate[], front: Vec3, cut: WholeFigure, near: ArrayLike<number>, rgb: (t: number) => readonly [number, number, number] | null): void {
  const S = splitterDefaults.pick.cut, tall = cut.high[2] - cut.low[2], facts = partFacts(mesh, list, front), eyes = list.filter((c) => / eye$/.test(c.name)).map((c) => ({ on: c.triangles, all: Array.from(c.triangles.keys()).filter((t) => c.triangles[t]), of: c }));
  list.forEach((c, i) => {
    const q = facts[i]!, side = /^(Left|Right) leg$/.exec(c.name)?.[1];
    if (side && q.top < cut.low[2] + S.leg.foot * tall) c.name = `${side} foot`;
    // A head has its eyes in it, and claws are at the end of a leg.
    else if (c.name.startsWith('Shell') || (c.name === 'Head' && !(eyes.length && eyes.every(({ all }) => c.triangles[all[0]!]))) || (/claw/i.test(c.name) && q.mid[2] > cut.low[2] + S.leg.end * tall)) c.name = 'Part';
  });
  const face = !eyes.length ? undefined : list.map((c, i) => ({ c, mm2: Math.hypot(facts[i]!.top - facts[i]!.low, facts[i]!.left - facts[i]!.right) })).filter(({ c }) => c.kind === 'colour' && /^Part/.test(c.name) && eyes.every(({ on, all }) => edgeAlong(near, all, (t) => !!on[t], (t) => !!c.triangles[t]) > 0.5)).sort((a, b) => a.mm2 - b.mm2)[0];
  if (face) face.c.name = 'Face';
  // The holes that eyes came out of tell the face too, but are no eyes.
  for (const { all, of } of eyes) if (mostlyMade(mesh, all)) of.name = 'Part';
  const unsure = list.filter((c) => /^Part/.test(c.name));
  plainNames(mesh, unsure, front, rgb).forEach((name, i) => { unsure[i]!.name = name; });
}
/**
 * One name for one thing: what Click a part found as well is called what it is there (`known`, null for what it did not find), and the others
 * keep their own names, each once. The two have to agree on a belly or claws: the front of a bodice and the toe of a shoe look like them.
 */
export function nameAsClicked(mesh: Mesh, list: { name: string; triangles?: Uint8Array }[], known: readonly (string | null)[], front: Vec3, rgb: (t: number) => readonly [number, number, number] | null): void {
  const unsure = list.filter((c, i) => c.triangles && !known[i] && /^(Belly|Underside)$|claw/i.test(c.name)) as { name: string; triangles: Uint8Array }[];
  plainNames(mesh, unsure, front, rgb).forEach((name, i) => { unsure[i]!.name = name; });
  const had = new Set<string>();
  // Those it has come first, and keep theirs.
  for (const i of list.map((_, k) => k).sort((a, b) => Number(!known[a]) - Number(!known[b]) || a - b)) {
    const first = known[i] ?? list[i]!.name, stem = first.replace(/(, .*) \d+$/, '$1');
    let name = first;
    for (let k = 2; had.has(name); k++) name = `${stem} ${k}`;
    had.add((list[i]!.name = name));
  }
}
/** What nobody can name for sure, by its colour and its place on this mesh: "Orange, left". Without colours: "Part, left". */
export function plainNames(mesh: Mesh, areas: readonly { triangles: Uint8Array }[], front: Vec3, rgb: ((t: number) => readonly [number, number, number] | null) | null): string[] {
  if (!areas.length) return [];
  const n = mesh.indices.length / 3, [all, ...facts] = partFacts(mesh, [{ triangles: new Uint8Array(n).fill(1) }, ...areas], front) as [PartFacts, ...PartFacts[]];
  return facts.map((q, i) => {
    const sum: Vec3 = [0, 0, 0];
    let many = 0;
    if (rgb) areas[i]!.triangles.forEach((v, t) => { const c = v ? rgb(t) : null; if (c) { const mm2 = triangleArea(mesh.positions, mesh.indices, t); many += mm2; for (let k = 0; k < 3; k++) sum[k]! += mm2 * c[k]!; } });
    const ahead = (q.mid[0] - all.mid[0]) * front[0] + (q.mid[1] - all.mid[1]) * front[1];
    return `${many ? colourWord(sum.map((v) => v / many) as Vec3) : 'Part'}, ${placeWord((q.left + q.right - all.left - all.right) / (all.left - all.right || 1), (q.mid[2] - all.low) / (all.top - all.low || 1), ahead)}`;
  });
}

type Placed = { z: number; x: number; y: number; area: number; top: number; low: number; left: number; right: number };
/** Names of what the shape tells apart, in place: arms and neck in the colour of the face, a bodice, a collar, gloves, feet, ears and what hangs on them. */
function nameByShape(names: string[], facts: readonly Placed[], parts: readonly Pick<ColourPart, 'kind' | 'colour' | 'beside'>[], colours: readonly (readonly [number, number, number])[], face: number, zLo: number, tall: number): void {
  const f = facts[face]!, skin = parts[face]!.colour, wide = f.left - f.right, all = facts.map((_, i) => i).filter((i) => i && !names[i]), free = (): number[] => all.filter((i) => !names[i]), side = (i: number): string => (facts[i]!.x > 0 ? 'Left' : 'Right');
  const near = (i: number, by: RegExp): boolean => [...parts[i]!.beside.keys()].some((k) => by.test(names[k]!)), large = (i: number): boolean => parts[i]!.kind !== 'small', middle = (i: number): boolean => Math.abs(facts[i]!.x) < 0.04 * tall;
  if (/^Face/.test(names[face]!)) names[face] = 'Face';
  // At the height of the eyes on both sides of the face: ears, and what hangs on them.
  for (const i of free()) {
    const q = facts[i]!;
    // An ear may come out of the hair with none of the face beside it.
    if (!(parts[i]!.beside.has(face) || (!large(i) && parts[i]!.colour === skin && near(i, /^Hair$/))) || Math.abs(q.x - f.x) < 0.3 * wide || q.top > f.top || q.z < f.low || q.area > 0.25 * f.area) continue;
    if (parts[i]!.colour === skin) names[i] = `${side(i)} ear`;
    else if (!large(i) && q.top < f.z + 0.1 * (f.top - f.low)) names[i] = `${side(i)} earring`;
  }
  // One of two found, the other hangs a little higher where the head is tilted.
  for (const i of all.filter((k) => names[k]!.endsWith(' earring'))) {
    const a = facts[i]!, other = `${a.x > 0 ? 'Right' : 'Left'} earring`;
    const j = names.includes(other) ? undefined : free().find((k) => { const b = facts[k]!; return !large(k) && parts[k]!.colour === parts[i]!.colour && (a.x - f.x) * (b.x - f.x) < 0 && Math.abs(b.x - f.x) > 0.3 * wide && Math.abs(a.z - b.z) < 0.06 * tall && Math.max(a.area, b.area) < 1.6 * Math.min(a.area, b.area); });
    if (j !== undefined) names[j] = other;
  }
  // Shoes or feet: two alike at the ground.
  for (const i of free()) for (const j of free()) if (i < j && Math.max(facts[i]!.top, facts[j]!.top) < zLo + 0.12 * tall && facts[i]!.x * facts[j]!.x < 0 && Math.max(facts[i]!.area, facts[j]!.area) < 1.6 * Math.min(facts[i]!.area, facts[j]!.area)) for (const k of [i, j]) names[k] = `${side(k)} foot`;
  // A layer that goes round the body: what the bodice can stand on as well.
  const round = facts[0]!.left - facts[0]!.right, layer = free().filter((i) => large(i) && facts[i]!.left - facts[i]!.right > 0.5 * round && facts[i]!.top < f.low + 0.02 * tall && facts[i]!.area > 0.1 * facts[0]!.area && facts[i]!.z < zLo + 0.5 * tall && (parts[i]!.beside.get(0) ?? 0) > 0);
  for (const i of layer) names[i] = facts[i]!.z > facts[0]!.z ? 'Upper skirt' : 'Lower skirt';
  // Skin below the face. What lies well below it is not the neck: two arms that meet under it.
  for (const i of free()) {
    const q = facts[i]!;
    if (parts[i]!.colour !== skin || (!large(i) && !parts[i]!.beside.has(face) && Math.abs(q.x) < 0.05 * tall) || q.z > f.z || q.top < zLo + 0.3 * tall) continue;
    const both = q.left > 0.03 * tall && q.right < -0.03 * tall && Math.abs(q.x) < 0.025 * tall;
    names[i] = parts[i]!.beside.has(face) || (both && q.top > f.low - 0.06 * tall && q.top - q.low < 0.15 * tall) ? (q.top - q.low > 0.2 * tall ? 'Neck and arms' : both && q.z < f.low - 0.06 * tall ? 'Arms' : 'Neck') : both ? 'Arms' : `${side(i)} arm`;
  }
  const stands = (i: number): number => [0, ...layer].reduce((s, k) => s + (parts[i]!.beside.get(k) ?? 0), 0);
  // The bodice stands on the skirt round the middle of the body; a flower or an apple held before it lies further in front.
  const onBody = free().filter((i) => large(i) && middle(i) && facts[i]!.y < 0.095 * tall && facts[i]!.top < f.z && facts[i]!.z > facts[0]!.z && [0, ...layer].some((k) => parts[i]!.beside.has(k)) && facts[i]!.left - facts[i]!.right < 0.6 * round), most = Math.max(0, ...onBody.map((i) => facts[i]!.area)), bodice = onBody.filter((i) => facts[i]!.area > 0.3 * most).filter((i, _, l) => stands(i) > 0.3 * Math.max(...l.map(stands))).sort((a, b) => facts[a]!.y - facts[b]!.y)[0];
  if (bodice !== undefined) names[bodice] = 'Bodice';
  // Round the neck or the shoulders, above the bodice.
  const collar = free().filter((i) => large(i) && middle(i) && facts[i]!.y < 0.095 * tall && facts[i]!.left > 0.03 * tall && facts[i]!.right < -0.03 * tall && facts[i]!.z < f.z && facts[i]!.z > (bodice === undefined ? facts[0]!.top : facts[bodice]!.z) && near(i, /^(Face|Neck|Neck and arms|Bodice)$/)).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
  if (collar !== undefined) names[collar] = 'Collar';
  for (const i of free()) if (!large(i) && Math.abs(facts[i]!.x) < 0.02 * tall && facts[i]!.y < 0.06 * tall && facts[i]!.z < f.low + 0.03 * tall && facts[i]!.z > facts[0]!.top && near(i, /^(Face|Neck|Neck and arms)$/)) names[i] = 'Neckband';
  // More hair, a part of its own by its colour or its shape. With a band between two, the smaller one, on the face further to the front, is the fringe; what else is put up is a bun.
  let hair = names.indexOf('Hair');
  const word = (i: number): string => (parts[i]!.colour >= 0 ? colourWord(colours[parts[i]!.colour]!) : ''), at = hair;
  if (at > 0) {
    const more = free().filter((i) => large(i) && word(i) && word(i) === word(at)), beyond = more.find((i) => free().some((k) => large(k) && word(k) !== word(at) && parts[k]!.beside.has(i) && parts[k]!.beside.has(at)));
    if (beyond !== undefined) {
      const [front, back] = facts[beyond]!.y > facts[at]!.y ? [beyond, at] : [at, beyond];
      if (parts[front]!.beside.has(face) && facts[front]!.area < facts[back]!.area) { names[front] = 'Fringe'; names[back] = 'Hair'; hair = back; }
    }
    const bun = more.find((i) => !names[i] && facts[i]!.z > f.top && [...parts[i]!.beside.keys()].some((k) => k === hair || parts[k]!.beside.has(hair)));
    if (bun !== undefined) names[bun] = 'Hair bun';
  }
}
/** After the sleeves are known: what goes on from them to the hands, and the bands between. */
function nameHands(names: string[], facts: readonly Placed[], parts: readonly Pick<ColourPart, 'kind' | 'beside' | 'colour'>[], face: number, tall: number): void {
  const near = (i: number, by: RegExp): boolean => [...parts[i]!.beside.keys()].some((k) => by.test(names[k]!)), side = (i: number): string => (facts[i]!.x > 0 ? 'Left' : 'Right');
  for (let i = 1; i < parts.length; i++) {
    const q = facts[i]!;
    if (names[i]) continue;
    if (parts[i]!.kind === 'small') { if (near(i, / sleeve$/) && near(i, /( arm|Arms| glove)$/i) && Math.abs(q.x) > 0.04 * tall) names[i] = `${side(i)} cuff`; continue; }
    // Not what the hands hold: there the arms reach down to it.
    if (q.y <= 0 || q.top > facts[face]!.z || q.z < facts[0]!.z || !near(i, /( sleeve|Collar| arm|Arms| cuff)$/) || names.some((v, k) => /( arm|Arms|arms)$/.test(v) && facts[k]!.low < q.low + 0.01 * tall)) continue;
    names[i] = Math.abs(q.x) > 0.02 * tall ? `${side(i)} glove` : 'Gloves';
  }
  // One hand laid over the other: only the first reaches its arm, the other touches that hand.
  const first = names.findIndex((v) => / glove$/.test(v)), other = names[first] === 'Left glove' ? 'Right glove' : 'Left glove';
  if (first < 0 || names.includes(other)) return;
  const f = facts[first]!, i = facts.findIndex((q, k) => k > 0 && !names[k] && parts[k]!.colour === parts[first]!.colour && parts[k]!.beside.has(first) && q.y > 0 && Math.abs(q.z - f.z) < 0.06 * tall && q.area > 0.3 * f.area && q.area < 3 * f.area && (q.x > f.x) === (other === 'Left glove'));
  if (i > 0) names[i] = other;
}

/** A colour in one plain word, for a thing nobody can name more surely. */
export function colourWord([r, g, b]: readonly [number, number, number]): string {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), light = (hi + lo) / 510, strong = hi - lo;
  if (strong < 28 || strong < 0.14 * hi) return light > 0.75 ? 'White' : light < 0.2 ? 'Black' : 'Gray';
  const hue = (60 * (hi === r ? ((g - b) / strong + 6) % 6 : hi === g ? (b - r) / strong + 2 : (r - g) / strong + 4)) % 360;
  if (light < 0.13) return 'Black';
  if (hue < 14 || hue >= 345) return light > 0.68 ? 'Pink' : 'Red';
  if (hue < 45 && (hi < 165 || hue < 40)) return hi < 165 ? 'Brown' : light > 0.72 ? 'Beige' : 'Orange';
  if (hue < 68) return hi < 130 ? 'Brown' : 'Yellow';
  if (hue < 165) return 'Green';
  if (hue < 195) return 'Turquoise';
  if (hue < 255) return 'Blue';
  if (hue < 300) return 'Purple';
  return 'Pink';
}

/** Where on a part something lies, in one word: `x`: how far to its left, in times half its width; `height`: 0 at its bottom, 1 at its top. */
export const placeWord = (x: number, height: number, ahead: number): string => (Math.abs(x) > 0.3 ? (x > 0 ? 'left' : 'right') : height > 0.75 ? 'top' : height < 0.2 ? 'bottom' : ahead < 0 ? 'back' : 'front');
/** Where the skin of a part lies: its middle, the way it faces (not of length 1), how high and low it goes, and how far to the figure's left and right. */
export interface PartFacts { mid: Vec3; n: Vec3; top: number; low: number; left: number; right: number }
export function partFacts(mesh: Mesh, parts: readonly { triangles: Uint8Array }[], F: Vec3): PartFacts[] {
  const L: Vec3 = [-F[1], F[0], 0], p = mesh.positions;
  return areaFacts(mesh, parts).map(({ mid, n }, i) => {
    let top = -Infinity, low = Infinity, left = -Infinity, right = Infinity;
    parts[i]!.triangles.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const q = 3 * mesh.indices[3 * t + k]!, x = p[q]! * L[0] + p[q + 1]! * L[1]; top = Math.max(top, p[q + 2]!); low = Math.min(low, p[q + 2]!); left = Math.max(left, x); right = Math.min(right, x); } });
    return { mid, n, top, low, left, right };
  });
}
/** Of parts told by shape as well (`shapePlan.ts`): where each lies, and the ones whose name is known from what they are, an eye or a mouth. */
export interface ShapeNames { facts: readonly PartFacts[]; sure: readonly string[] }
/**
 * The parts of a figure of several large colours (`colourParts`) in the words a person would use, where shape, place and neighbours tell
 * surely what a part is: eyes, the face they are in, hair round that face, arms in the colour of the face, sleeves over them. Anything else
 * has its colour and its place: "Yellow, back". No two have the same name. `cut`: the figure these are one part of, for heights and sides; only
 * where a face is told for sure has anything more than a colour and a place then.
 */
export function nameParts(mesh: Mesh, parts: readonly Pick<ColourPart, 'triangles' | 'kind' | 'areaMm2' | 'colour' | 'beside' | 'openings'>[], colours: readonly (readonly [number, number, number])[], { front, cut }: Pick<Frame, 'front'> & { cut?: WholeFigure | null }, byShape?: ShapeNames): string[] {
  // Left and right of the body, the largest part: a braid or a tail to one side moves the middle of the whole.
  const [zLo, tall] = frameOf(mesh, cut), F = front, L: Vec3 = [-F[1], F[0], 0], known = byShape?.facts ?? partFacts(mesh, parts, front), c = cut?.centre ?? known[0]!.mid, names: string[] = parts.map(() => ''), all = parts.reduce((s, q) => s + q.areaMm2, 0), cl = c[0] * L[0] + c[1] * L[1];
  const facts = known.map(({ mid, n, top, low, left, right }, i) => {
    const r = [mid[0] - c[0], mid[1] - c[1]], long = Math.hypot(...n) || 1;
    return { z: mid[2], x: r[0]! * L[0] + r[1]! * L[1], y: r[0]! * F[0] + r[1]! * F[1], ahead: (n[0] * F[0] + n[1] * F[1]) / long, area: parts[i]!.areaMm2, top, low, left: left - cl, right: right - cl };
  });
  const free = (i: number): boolean => i > 0 && !names[i], line = (i: number): number => [...parts[i]!.beside.values()].reduce((a, b) => a + b, 0);
  /** Two alike, one on each side at the same height. */
  const mirrored = (i: number, j: number, most = 1.6): boolean => { const a = facts[i]!, b = facts[j]!; return a.x * b.x < 0 && Math.max(a.area, b.area) <= most * Math.min(a.area, b.area) && Math.abs(a.z - b.z) < 0.06 * tall && Math.abs(a.x + b.x) < 0.35 * Math.abs(a.x - b.x); };
  const side = (i: number): string => (facts[i]!.x > 0 ? 'Left' : 'Right');
  // Eyes: two alike in front in the upper half, both inside one part, and that part is the face.
  let face = -1;
  if (byShape) { byShape.sure.forEach((v, i) => { if (v) names[i] = v; }); face = names.indexOf('Face'); }
  for (let i = 1; i < parts.length && face < 0; i++) for (let j = i + 1; j < parts.length && face < 0; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (a.area + b.area > 0.06 * all || !mirrored(i, j) || Math.min(a.z, b.z) < zLo + tall / 2 || Math.min(a.ahead, b.ahead) < 0.5) continue;
    // On the front of it: two earrings are not.
    for (const [k, l] of parts[i]!.beside) if (k && facts[k]!.y < Math.min(a.y, b.y) && l > 0.6 * line(i) && (parts[j]!.beside.get(k) ?? 0) > 0.6 * line(j)) { face = k; names[i] = `${side(i)} eye`; names[j] = `${side(j)} eye`; }
  }
  if (face < 0) {
    // Eyes too small to be parts: the largest part high up in front that something else goes round.
    const best = facts.map((_, i) => i).filter((i) => i && facts[i]!.top > zLo + 0.6 * tall && facts[i]!.z > zLo + 0.45 * tall && facts[i]!.ahead > 0.3 && Math.abs(facts[i]!.x) < 0.08 * tall && facts[i]!.area > 0.01 * all && [...parts[i]!.beside].some(([k, l]) => k && l > 0.4 * line(i) && facts[k]!.top > facts[i]!.top)).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    // Or one that something small lies in, in front high up, with hair or a hat above it: the other eye was not told from it.
    const round = facts.map((_, i) => i).filter((i) => i && parts[i]!.kind === 'small' && facts[i]!.z > zLo + 0.6 * tall && facts[i]!.ahead > 0.5 && Math.abs(facts[i]!.x) < 0.12 * tall).flatMap((i) => [...parts[i]!.beside].filter(([k, l]) => k && l > 0.6 * line(i) && parts[k]!.kind === 'large' && [...parts[k]!.beside.keys()].some((o) => facts[o]!.top > facts[k]!.top)).map(([k]) => k));
    face = best ?? round.sort((a, b) => facts[b]!.area - facts[a]!.area)[0] ?? -1;
  }
  const sure = splitterDefaults.pick.cut.face, head = facts[face];
  if (cut && head && (head.top < zLo + sure.top * tall || head.z < zLo + sure.mid * tall)) { names.fill(''); face = -1; }
  if (face > 0) {
    const f = facts[face]!, skin = parts[face]!.colour;
    // Hair goes over the face and down beside or behind it; a hat only sits on top.
    const over = [...parts[face]!.beside.keys()].filter((i) => free(i) && facts[i]!.top > f.top - 0.02 * tall && facts[i]!.area > 0.3 * f.area).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    if (over !== undefined && parts[over]!.colour !== skin) names[over] = facts[over]!.low < (f.top + f.low) / 2 ? 'Hair' : 'Top of the head';
    // One piece of skin from the face down over the neck to the hands.
    names[face] = f.low < zLo + 0.55 * tall && f.top - f.low > 0.35 * tall ? 'Face and arms' : 'Face';
    if (byShape) nameByShape(names, facts, parts, colours, face, zLo, tall);
    // Skin below the face: the neck right under it, arms, legs.
    const more = facts.map((_, i) => i).filter((i) => free(i) && parts[i]!.colour === skin && parts[i]!.kind !== 'pattern' && facts[i]!.z < f.z);
    for (const i of more) {
      const q = facts[i]!, wide = q.left > 0.03 * tall && q.right < -0.03 * tall, low = q.top < zLo + 0.45 * tall && q.low < zLo + 0.2 * tall;
      const openings = parts[i]!.openings;
      if (openings) names[i] = openings > 1 || wide ? 'Arms' : `${side(i)} arm`;
      else if (q.top > f.low - 0.06 * tall && Math.abs(q.x) < 0.03 * tall && q.left - q.right < 0.8 * (f.left - f.right) && q.y < f.y + 0.02 * tall) names[i] = 'Neck'; // Not before the face: light on a flower held in front of it.
      else if (parts[i]!.kind !== 'small') names[i] = wide ? (low ? 'Legs' : 'Arms') : Math.abs(q.x) > 0.03 * tall ? `${side(i)} ${low ? 'leg' : 'arm'}` : '';
    }
    // A sleeve lies on the arm or right above it, to one side.
    const arms = facts.map((_, i) => i).filter((i) => /arms?$/i.test(names[i]!));
    const sleeves = facts.map((_, i) => i).filter((i) => free(i) && parts[i]!.kind !== 'small' && Math.abs(facts[i]!.x) > 0.04 * tall && facts[i]!.left * facts[i]!.right > 0 && arms.some((a) => parts[i]!.beside.has(a) && facts[i]!.z > facts[a]!.z));
    for (const i of sleeves) if (!sleeves.some((j) => j !== i && Math.sign(facts[j]!.x) === Math.sign(facts[i]!.x) && facts[j]!.area > facts[i]!.area)) names[i] = `${side(i)} sleeve`;
    // Without bare arms: two alike beside the body, right under the head.
    for (let i = 1; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = facts[i]!, b = facts[j]!;
      if (!free(i) || !free(j) || parts[i]!.kind === 'small' || parts[j]!.kind === 'small' || !mirrored(i, j) || Math.min(Math.abs(a.x), Math.abs(b.x)) < 0.05 * tall || Math.max(a.z, b.z) > f.z || Math.min(a.z, b.z) < facts[0]!.z) continue;
      // Two that meet in front of the body hold hands: long gloves. Unless the bare arms come out below them: sleeves off the shoulder.
      const bare = parts.some((q, k) => k !== face && q.kind !== 'small' && q.colour === skin && (q.beside.has(i) || q.beside.has(j)) && facts[k]!.z < Math.min(a.z, b.z));
      const what = byShape && !bare && parts[i]!.beside.has(j) && a.y > 0 && b.y > 0 ? 'glove' : 'sleeve';
      for (const k of [i, j]) { names[k] = `${side(k)} ${what}`; sleeves.push(k); }
    }
    // Skin that ends in a sleeve is an arm.
    for (let i = 1; i < parts.length; i++) if (free(i) && parts[i]!.colour === skin && facts[i]!.z < f.z && sleeves.some((k) => names[k] && parts[i]!.beside.has(k) && facts[i]!.z < facts[k]!.z)) names[i] = `${side(i)} arm`;
    if (byShape) nameHands(names, facts, parts, face, tall);
    // What goes on from the arms or the sleeves, in front of the body, in a colour of its own.
    const limbs = facts.map((_, i) => i).filter((i) => /( arm|Arms| sleeve)$/.test(names[i]!));
    for (let i = 1; i < parts.length; i++) {
      const q = facts[i]!;
      if (!free(i) || parts[i]!.kind === 'small' || !limbs.some((k) => parts[i]!.beside.has(k) && q.z < facts[k]!.z) || q.y <= 0 || q.top > f.z || byShape || names.some((n) => n === 'Arms')) continue;
      if (Math.abs(q.x) > 0.03 * tall) names[i] = `${side(i)} glove`;
      else if (q.left > 0.04 * tall && q.right < -0.04 * tall && q.area < 0.5 * facts[0]!.area) names[i] = 'Gloves';
    }
    // A band over the hair, from one side of the head to the other.
    const hair = names.indexOf('Hair');
    if (hair >= 0) for (let i = 1; i < parts.length; i++) if (free(i) && parts[i]!.kind !== 'small' && facts[i]!.left > 0.25 * (f.left - f.right) && facts[i]!.right < -0.25 * (f.left - f.right) && (parts[i]!.beside.get(hair) ?? 0) + (parts[i]!.beside.get(names.indexOf('Fringe')) ?? 0) > 0.6 * line(i) && facts[i]!.top < facts[hair]!.top + 0.05 * tall) { names[i] = 'Hair band'; break; }
    // What the arms or the sleeves come out of, above what stands on the ground; a flower held before it lies further in front.
    const top = facts.map((_, i) => i).filter((i) => free(i) && parts[i]!.kind !== 'small' && Math.abs(facts[i]!.x) < 0.04 * tall && facts[i]!.y < 0.095 * tall && facts[i]!.top < f.z && (parts[i]!.beside.get(0) ?? 0) > 0 && facts[i]!.z > facts[0]!.z && [...arms, ...sleeves].some((a) => parts[i]!.beside.has(a))).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    if (top !== undefined && !byShape) names[top] = 'Bodice';
    // A layer round the body, below that.
    const wide = facts[0]!.left - facts[0]!.right;
    for (let i = 1; i < parts.length; i++) { const q = facts[i]!; if (free(i) && parts[i]!.kind !== 'small' && q.left - q.right > 0.5 * wide && q.top < f.low && (parts[i]!.beside.get(0) ?? 0) > 0.5 * line(i)) names[i] = q.z > facts[0]!.z ? 'Upper skirt' : 'Lower skirt'; }
  }
  // Two layers of a skirt are told apart by a number.
  names.forEach((n, i) => { const had = n ? names.slice(0, i).filter((o) => o === n || o.startsWith(`${n} `) && /^\d+$/.test(o.slice(n.length + 1))).length : 0; if (had) names[i] = `${n} ${had + 1}`; });
  // The rest by colour and place, the largest first: on a part that was cut, by the place on that part.
  const [bottom, own] = heightOf(mesh), from = facts.reduce((a, q) => Math.max(a, q.left), -Infinity), to = facts.reduce((a, q) => Math.min(a, q.right), Infinity);
  const taken = new Map<string, number>();
  for (const n of names) if (n) taken.set(n, (taken.get(n) ?? 0) + 1);
  return names.map((name, i) => {
    if (name || (!i && !cut)) return name;
    const q = facts[i]!, across = (facts[0]!.left - facts[0]!.right) / 2 || 1, height = (q.z - zLo) / tall;
    const place = cut ? placeWord((q.left + q.right - from - to) / (from - to || 1), (q.z - bottom) / (own || 1), q.y) : placeWord(q.x / across, height, q.y);
    const base = `${parts[i]!.colour >= 0 ? colourWord(colours[parts[i]!.colour]!) : 'Part'}, ${place}`, had = (taken.get(base) ?? 0) + 1;
    taken.set(base, had);
    return had > 1 ? `${base} ${had}` : base;
  });
}
/** What `cleanOrder` asks of the shape. */
export interface OrderAsk {
  /** Skin on the wrong part for an order (`pullOrders`), mm2. */
  sum: (order: readonly Uint8Array[]) => number;
  touch: (a: Uint8Array, b: Uint8Array) => boolean;
  areaOf: (on: Uint8Array) => number;
  /** A part in its two halves, once `gone` is off. */
  halves: (top: Uint8Array, gone: Uint8Array) => { front: Uint8Array; back: Uint8Array } | null;
  sizes: Pick<PullOrderSizes, 'gainMm2' | 'gainShare' | 'halvesFromMm2'>;
  /** Whether the plan may have one part more. */
  room: boolean;
}
/**
 * The parts of a figure in the order they come off, the one that leaves least skin on the wrong part. Hair and face change places where that
 * is clearly cleaner: a lock over the forehead holds the face. A top that arms go round, where face and arms are one piece of skin, is taken
 * in a front and a back before the skin, which keeps the chest inside it: in one piece, some of it ends on the arms.
 */
export function cleanOrder<T extends { name: string; triangles?: Uint8Array }>(list: readonly T[], { sum, touch, areaOf, halves, sizes, room }: OrderAsk): T[] {
  const isFace = (i: T): boolean => i.name === 'Face' || i.name === 'Face and arms', face = list.find(isFace), hair = list.find((i) => i.name === 'Hair'), out = [...list];
  if (!face?.triangles || !hair?.triangles || !touch(hair.triangles, face.triangles)) return out;
  const [a, b] = [out.indexOf(face), out.indexOf(hair)], now = a < b ? [face.triangles, hair.triangles] : [hair.triangles, face.triangles];
  if (cleanerOrder([sum(now), sum([...now].reverse())], sizes)) {
    // The later of the two goes right before the earlier.
    out.splice(Math.min(a, b), 0, ...out.splice(Math.max(a, b), 1));
  }
  if (!room || face.name !== 'Face and arms' || out.indexOf(hair) > out.indexOf(face)) return out;
  // The largest thing on the skin that is not in front of it all, as an eye is.
  const top = out.filter((i) => i !== face && i !== hair && i.triangles && !/ (eye|arm|sleeve)$/.test(i.name) && touch(i.triangles, face.triangles!)).sort((p, q) => areaOf(q.triangles!) - areaOf(p.triangles!))[0];
  if (!top) return out;
  const before = sum([hair.triangles]), whole = sum([hair.triangles, face.triangles, top.triangles!]) - before;
  if (whole < sizes.halvesFromMm2) return out;
  const two = halves(top.triangles!, hair.triangles);
  // About as good is good enough: the skin stays whole. One piece only where it is clearly cleaner.
  if (!two || sum([hair.triangles, two.back, two.front, face.triangles]) - before >= whole + sizes.gainMm2) return out;
  out.splice(out.indexOf(top), 1);
  out.splice(out.indexOf(face), 0, { ...top, name: `${top.name || 'Top'}, back`, triangles: two.back }, { ...top, name: `${top.name || 'Top'}, front`, triangles: two.front });
  return out;
}

/** Where things are on a figure: which way it faces, its left and right, and what its areas of colour are (eyes, a mouth). Plain functions, without the worker around them. */
import { cleanerOrder, sideOf, triangleArea, type ColourPart, type PartCandidate, type PullOrderSizes, type TriMesh, type Vec3 } from '@charm-studio/mesh';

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
/** Names areas of colour by where they are on the figure (`frame`): two alike, side by side on the front of the upper half, are the eyes. */
export function nameAreas(mesh: Mesh, areas: PartCandidate[], frame: Frame): void {
  const [zLo, tall] = heightOf(mesh), F = frame.front, L: Vec3 = [-F[1], F[0], 0], c = frame.centre;
  // Across (to the figure's left) and forward from the middle of its body.
  const facts = areaFacts(mesh, areas).map(({ mid, n, area }) => {
    const r = [mid[0] - c[0], mid[1] - c[1]];
    return { mid, area, x: r[0]! * L[0] + r[1]! * L[1], y: r[0]! * F[0] + r[1]! * F[1], front: n[0] * F[0] + n[1] * F[1] > 0.5 * Math.hypot(...n) };
  });
  const named = new Set<number>(areas.flatMap((a, i) => (a.name ? [i] : [])));
  let k = 0;
  // Two alike areas mirrored left and right are a pair; on the front of the upper half, they are the eyes.
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (named.has(i) || named.has(j) || a.front !== b.front) continue;
    if (Math.max(a.area, b.area) > 1.6 * Math.min(a.area, b.area) || Math.abs(a.x + b.x) > 0.15 * Math.abs(a.x - b.x) || Math.abs(a.mid[2] - b.mid[2]) > 0.1 * tall || Math.abs(a.y - b.y) > 0.1 * tall) continue;
    const eyes = a.front && a.mid[2] > zLo + tall / 2 && b.mid[2] > zLo + tall / 2, n = ++k;
    areas[i]!.name = eyes ? (a.x > 0 ? 'Left eye' : 'Right eye') : `Area ${n}, ${a.x > 0 ? 'left' : 'right'}`;
    areas[j]!.name = eyes ? (b.x > 0 ? 'Left eye' : 'Right eye') : `Area ${n}, ${b.x > 0 ? 'left' : 'right'}`;
    areas[i]!.pair = areas[j]!.pair = `area ${n}`;
    named.add(i).add(j);
  }
  // A small area alone in the middle of the front of the upper half, below the eyes, is the mouth.
  let skin = 0;
  for (let t = 0; t < mesh.indices.length / 3; t++) skin += triangleArea(mesh.positions, mesh.indices, t);
  const most = Math.max(0.08 * facts.reduce((n, f) => n + f.area, 0), 0.03 * skin), wide = Math.max(...facts.map((f) => Math.abs(f.x))) || 1;
  const eyeZ = areas.flatMap((a, i) => (a.name?.endsWith(' eye') ? [facts[i]!.mid[2]] : []));
  let mouth = -1;
  facts.forEach((f, i) => {
    if (named.has(i) || !f.front || f.mid[2] < zLo + tall / 2 || Math.abs(f.x) > 0.15 * wide || f.area > most) return;
    if (eyeZ.length && f.mid[2] > Math.min(...eyeZ)) return;
    if (mouth < 0 || f.area > facts[mouth]!.area) mouth = i;
  });
  if (mouth >= 0) { areas[mouth]!.name = 'Mouth'; named.add(mouth); }
  // On a figure whose body stays in one piece: a large one in the middle of the front, below the middle, is the belly, and what it goes on as under the body its underside.
  const belly = facts.findIndex((f, i) => !named.has(i) && areas[i]!.own && f.front && f.area > 0.03 * skin && f.mid[2] < zLo + 0.6 * tall && Math.abs(f.x) < 0.1 * tall);
  if (belly >= 0) {
    areas[belly]!.name = 'Belly';
    named.add(belly);
    const under = areas.findIndex((a, i) => !named.has(i) && a.whole !== undefined && a.whole === areas[belly]!.whole);
    if (under >= 0) { areas[under]!.name = 'Underside'; named.add(under); }
  }
  areas.forEach((a, i) => { if (!named.has(i)) a.name = `Area ${++k}`; });
}

/** A colour in one plain word, for a thing nobody can name more surely. */
export function colourWord([r, g, b]: readonly [number, number, number]): string {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), light = (hi + lo) / 510, strong = hi - lo;
  if (strong < 28 || strong < 0.14 * hi) return light > 0.75 ? 'White' : light < 0.2 ? 'Black' : 'Grey';
  const hue = (60 * (hi === r ? ((g - b) / strong + 6) % 6 : hi === g ? (b - r) / strong + 2 : (r - g) / strong + 4)) % 360;
  if (light < 0.13) return 'Black';
  if (hue < 14 || hue >= 345) return light > 0.68 ? 'Pink' : 'Red';
  if (hue < 45) return hi < 165 ? 'Brown' : light > 0.72 ? 'Beige' : 'Orange';
  if (hue < 68) return hi < 130 ? 'Brown' : 'Yellow';
  if (hue < 165) return 'Green';
  if (hue < 195) return 'Turquoise';
  if (hue < 255) return 'Blue';
  if (hue < 300) return 'Purple';
  return 'Pink';
}

/**
 * The parts of a figure of several large colours (`colourParts`) in the words a person would use, where shape, place and neighbours tell
 * surely what a part is: eyes, the face they are in, hair round that face, arms in the colour of the face, sleeves over them. Anything else
 * has its colour and its place: "Yellow, back". No two have the same name.
 */
export function nameParts(mesh: Mesh, parts: readonly ColourPart[], colours: readonly (readonly [number, number, number])[], { front }: Pick<Frame, 'front'>): string[] {
  // Left and right of the body, the largest part: a braid or a tail to one side moves the middle of the whole.
  const [zLo, tall] = heightOf(mesh), F = front, L: Vec3 = [-F[1], F[0], 0], c = areaFacts(mesh, parts.slice(0, 1))[0]!.mid, names: string[] = parts.map(() => ''), all = parts.reduce((s, q) => s + q.areaMm2, 0);
  const facts = areaFacts(mesh, parts).map(({ mid, n }, i) => {
    const r = [mid[0] - c[0], mid[1] - c[1]], long = Math.hypot(...n) || 1;
    let top = -Infinity, low = Infinity, left = -Infinity, right = Infinity;
    parts[i]!.triangles.forEach((v, t) => { if (v) for (let k = 0; k < 3; k++) { const q = 3 * mesh.indices[3 * t + k]!, p = mesh.positions, x = (p[q]! - c[0]) * L[0] + (p[q + 1]! - c[1]) * L[1]; top = Math.max(top, p[q + 2]!); low = Math.min(low, p[q + 2]!); left = Math.max(left, x); right = Math.min(right, x); } });
    return { z: mid[2], x: r[0]! * L[0] + r[1]! * L[1], y: r[0]! * F[0] + r[1]! * F[1], ahead: (n[0] * F[0] + n[1] * F[1]) / long, area: parts[i]!.areaMm2, top, low, left, right };
  });
  const free = (i: number): boolean => i > 0 && !names[i], line = (i: number): number => [...parts[i]!.beside.values()].reduce((a, b) => a + b, 0);
  /** Two alike, one on each side at the same height. */
  const mirrored = (i: number, j: number, most = 1.6): boolean => { const a = facts[i]!, b = facts[j]!; return a.x * b.x < 0 && Math.max(a.area, b.area) <= most * Math.min(a.area, b.area) && Math.abs(a.z - b.z) < 0.06 * tall && Math.abs(a.x + b.x) < 0.35 * Math.abs(a.x - b.x); };
  const side = (i: number): string => (facts[i]!.x > 0 ? 'Left' : 'Right');
  // Eyes: two alike in front in the upper half, both inside one part, and that part is the face.
  let face = -1;
  for (let i = 1; i < parts.length && face < 0; i++) for (let j = i + 1; j < parts.length && face < 0; j++) {
    const a = facts[i]!, b = facts[j]!;
    if (a.area + b.area > 0.06 * all || !mirrored(i, j) || Math.min(a.z, b.z) < zLo + tall / 2 || Math.min(a.ahead, b.ahead) < 0.5) continue;
    for (const [k, l] of parts[i]!.beside) if (k && l > 0.6 * line(i) && (parts[j]!.beside.get(k) ?? 0) > 0.6 * line(j)) { face = k; names[i] = `${side(i)} eye`; names[j] = `${side(j)} eye`; }
  }
  if (face < 0) {
    // Eyes too small to be parts: the largest part high up in front that something else goes round.
    const best = facts.map((_, i) => i).filter((i) => i && facts[i]!.top > zLo + 0.6 * tall && facts[i]!.z > zLo + 0.45 * tall && facts[i]!.ahead > 0.3 && Math.abs(facts[i]!.x) < 0.08 * tall && facts[i]!.area > 0.01 * all && [...parts[i]!.beside].some(([k, l]) => k && l > 0.4 * line(i) && facts[k]!.top > facts[i]!.top)).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    // Or one that something small lies in, in front high up, with hair or a hat above it: the other eye was not told from it.
    const round = facts.map((_, i) => i).filter((i) => i && parts[i]!.kind === 'small' && facts[i]!.z > zLo + 0.6 * tall && facts[i]!.ahead > 0.5 && Math.abs(facts[i]!.x) < 0.12 * tall).flatMap((i) => [...parts[i]!.beside].filter(([k, l]) => k && l > 0.6 * line(i) && parts[k]!.kind === 'large' && [...parts[k]!.beside.keys()].some((o) => facts[o]!.top > facts[k]!.top)).map(([k]) => k));
    face = best ?? round.sort((a, b) => facts[b]!.area - facts[a]!.area)[0] ?? -1;
  }
  if (face > 0) {
    const f = facts[face]!, skin = parts[face]!.colour;
    // Hair goes over the face and down beside or behind it; a hat only sits on top.
    const over = [...parts[face]!.beside.keys()].filter((i) => free(i) && facts[i]!.top > f.top - 0.02 * tall && facts[i]!.area > 0.3 * f.area).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    if (over !== undefined && parts[over]!.colour !== skin) names[over] = facts[over]!.low < (f.top + f.low) / 2 ? 'Hair' : 'Top of the head';
    // One piece of skin from the face down over the neck to the hands.
    names[face] = f.low < zLo + 0.55 * tall && f.top - f.low > 0.35 * tall ? 'Face and arms' : 'Face';
    // Skin below the face: the neck right under it, arms, legs.
    const more = facts.map((_, i) => i).filter((i) => free(i) && parts[i]!.colour === skin && parts[i]!.kind !== 'pattern' && facts[i]!.z < f.z);
    for (const i of more) {
      const q = facts[i]!, wide = q.left > 0.03 * tall && q.right < -0.03 * tall, low = q.top < zLo + 0.45 * tall && q.low < zLo + 0.2 * tall;
      const openings = parts[i]!.openings;
      if (openings) names[i] = openings > 1 || wide ? 'Arms' : `${side(i)} arm`;
      else if (q.top > f.low - 0.06 * tall && Math.abs(q.x) < 0.03 * tall && q.left - q.right < 0.8 * (f.left - f.right)) names[i] = 'Neck';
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
      for (const k of [i, j]) { names[k] = `${side(k)} sleeve`; sleeves.push(k); }
    }
    // Skin that ends in a sleeve is an arm.
    for (let i = 1; i < parts.length; i++) if (free(i) && parts[i]!.colour === skin && facts[i]!.z < f.z && sleeves.some((k) => names[k] && parts[i]!.beside.has(k) && facts[i]!.z < facts[k]!.z)) names[i] = `${side(i)} arm`;
    // What goes on from the arms or the sleeves, in front of the body, in a colour of its own.
    const limbs = facts.map((_, i) => i).filter((i) => /( arm|Arms| sleeve)$/.test(names[i]!));
    for (let i = 1; i < parts.length; i++) {
      const q = facts[i]!;
      if (!free(i) || parts[i]!.kind === 'small' || !limbs.some((k) => parts[i]!.beside.has(k) && q.z < facts[k]!.z) || q.y <= 0 || q.top > f.z || names.some((n) => n === 'Arms')) continue;
      if (Math.abs(q.x) > 0.03 * tall) names[i] = `${side(i)} glove`;
      else if (q.left > 0.04 * tall && q.right < -0.04 * tall && q.area < 0.5 * facts[0]!.area) names[i] = 'Gloves';
    }
    // A band over the hair, from one side of the head to the other.
    const hair = names.indexOf('Hair');
    if (hair >= 0) for (let i = 1; i < parts.length; i++) if (free(i) && parts[i]!.kind !== 'small' && facts[i]!.left > 0.25 * (f.left - f.right) && facts[i]!.right < -0.25 * (f.left - f.right) && (parts[i]!.beside.get(hair) ?? 0) > 0.6 * line(i) && facts[i]!.top < facts[hair]!.top + 0.05 * tall) { names[i] = 'Hair band'; break; }
    // What the arms or the sleeves come out of, above what stands on the ground; a flower held before it lies further in front.
    const top = facts.map((_, i) => i).filter((i) => free(i) && parts[i]!.kind !== 'small' && Math.abs(facts[i]!.x) < 0.04 * tall && facts[i]!.y < 0.095 * tall && facts[i]!.top < f.z && (parts[i]!.beside.get(0) ?? 0) > 0 && facts[i]!.z > facts[0]!.z && [...arms, ...sleeves].some((a) => parts[i]!.beside.has(a))).sort((a, b) => facts[b]!.area - facts[a]!.area)[0];
    if (top !== undefined) names[top] = 'Bodice';
    // A layer round the body, below that.
    const wide = facts[0]!.left - facts[0]!.right;
    for (let i = 1; i < parts.length; i++) { const q = facts[i]!; if (free(i) && parts[i]!.kind !== 'small' && q.left - q.right > 0.5 * wide && q.top < f.low && (parts[i]!.beside.get(0) ?? 0) > 0.5 * line(i)) names[i] = q.z > facts[0]!.z ? 'Upper skirt' : 'Lower skirt'; }
  }
  // Two layers of a skirt are told apart by a number.
  names.forEach((n, i) => { const had = n ? names.slice(0, i).filter((o) => o === n || o.startsWith(`${n} `) && /^\d+$/.test(o.slice(n.length + 1))).length : 0; if (had) names[i] = `${n} ${had + 1}`; });
  // The rest by colour and place, the largest first.
  const taken = new Map<string, number>();
  for (const n of names) if (n) taken.set(n, (taken.get(n) ?? 0) + 1);
  return names.map((name, i) => {
    if (name || !i) return name;
    const q = facts[i]!, across = (facts[0]!.left - facts[0]!.right) / 2 || 1, height = (q.z - zLo) / tall;
    const place = Math.abs(q.x) > 0.3 * across ? (q.x > 0 ? 'left' : 'right') : height > 0.75 ? 'top' : height < 0.2 ? 'bottom' : q.y < 0 ? 'back' : 'front';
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

import { beforeAll, describe, expect, it } from 'vitest';
import { checkMesh, connect, cutColours, engineBytes, lighten, likeOf, loadEngine, paletteOf, volume, type Engine, type LightenSizes, type Paint, type TriMesh } from '../src/index';
import type { Local } from '../src/cut';
import { FIRST_OWN, putBack } from '../src/lighten';
import { overlapping } from '../src/cleanSplit';
import { crossings } from '../src/crossings';
import { edges, triangleArea } from '../src/topology';
import { TriTree } from '../src/tree';
import { packChoice } from '../src/choice';
import { box, join, ring, sphere } from './shapes';

const sizes: LightenSizes = { moveMm: 0.02, colour: 10, mostLeft: 0.95 };
type RGB = [number, number, number];
const RED: RGB = [220, 30, 30], BLUE: RGB = [40, 60, 200], WHITE: RGB = [240, 240, 240];
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const middle = ({ positions: p, indices: x }: TriMesh, t: number): RGB => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as RGB;
const paint = (m: Local, look: (at: RGB, t: number) => RGB): Paint => ({ rgb: Uint8Array.from({ length: m.source.length }, (_, t) => t).reduce((out, _, t) => { out.set(look(middle(m, t), t), 3 * t); return out; }, new Uint8Array(3 * m.source.length)) });
/** The colour of each triangle afterwards, from the triangle of the model it is shown as. */
const after = (m: Local, rgb: Uint8Array): Uint8Array => { const out = new Uint8Array(3 * m.source.length); m.source.forEach((s, t) => { const f = Math.max(s, likeOf(s)); out.set(rgb.subarray(3 * f, 3 * f + 3), 3 * t); }); return out; };
const areaOf = (m: Local, rgb: Uint8Array, c: RGB): number => { let a = 0; for (let t = 0; t < m.source.length; t++) if (c.every((v, k) => rgb[3 * t + k] === v)) a += triangleArea(m.positions, m.indices, t); return a; };
/** The farthest any point of `a` is from `b`. */
const off = (a: TriMesh, b: TriMesh): number => { const tree = new TriTree(b.positions, b.indices); let far = 0; for (let i = 0; i < a.positions.length; i += 3) far = Math.max(far, tree.nearest(a.positions[i]!, a.positions[i + 1]!, a.positions[i + 2]!)); return far; };
/** A box with each face in `n` by `n` squares. */
function fineBox(w: number, n: number): Local {
  const p: number[] = [], x: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [0, 1]) {
    const o = p.length / 3, u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const q = [0, 0, 0]; q[axis] = side * w; q[u] = (i * w) / n; q[v] = (j * w) / n; p.push(...q); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = o + i * (n + 1) + j, b = a + n + 1; x.push(...(side ? [a, b, b + 1, a, b + 1, a + 1] : [a, b + 1, b, a, a + 1, b + 1])); }
  }
  return connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) });
}

/** A ball whose two rings of points beside the equator are this near to it. */
function stripe(half: number): Local {
  const m = connect(sphere(30, 101)), p = m.positions, near = Math.min(...[...Array(p.length / 3).keys()].map((v) => Math.abs(p[3 * v + 2]!)).filter((z) => z > 1e-6));
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2]!) < near * 1.01) {
    const z = Math.sign(p[i + 2]!) * half, k = Math.sqrt(900 - z * z) / Math.hypot(p[i]!, p[i + 1]!);
    p[i] = p[i]! * k;
    p[i + 1] = p[i + 1]! * k;
    p[i + 2] = z;
  }
  return m;
}

/** The mesh with a hair, if not said otherwise 1 mm long and 0.03 to 0.012 mm wide on some of its triangles, or, with `wideMm`, a flat triangle so wide in the middle of them. */
function hairy(m: Local, on: readonly number[], wideMm?: number, from = 0.03, to: number | ((t: number) => number) = 0.012, rings = 20, tall = 1): Local {
  const p = [...m.positions], x: number[] = [], RINGS = wideMm ? 0 : rings;
  for (let t = 0; t < m.source.length; t++) {
    const own = [...m.indices.subarray(3 * t, 3 * t + 3)];
    if (!on.includes(t)) {
      x.push(...own);
      continue;
    }
    const c = middle(m, t), long = Math.hypot(...c), side = Math.hypot(...[0, 1, 2].map((k) => p[3 * own[0]! + k]! - p[3 * own[1]! + k]!));
    let last = own;
    for (let i = 0; i <= RINGS; i++) {
      const wide = (wideMm ?? from - ((from - (typeof to === 'number' ? to : to(t))) * i) / RINGS) / side, ring = own.map((v) => {
        p.push(...[0, 1, 2].map((k) => c[k]! + wide * (p[3 * v + k]! - c[k]!) + (c[k]! / long) * (RINGS && (tall * i) / RINGS)));
        return p.length / 3 - 1;
      });
      for (let k = 0; k < 3; k++) x.push(last[k]!, last[(k + 1) % 3]!, ring[(k + 1) % 3]!, last[k]!, ring[(k + 1) % 3]!, ring[k]!);
      last = ring;
    }
    x.push(...last);
  }
  return connect({ positions: Float32Array.from(p), indices: Uint32Array.from(x) });
}

describe('Make lighter', () => {
  it('gives a dense ball far fewer triangles, moves it no more than allowed and says how far', () => {
    const m = connect(sphere(30, 160)), r = lighten(engine, m, null, sizes), l = r.mesh!;
    expect(r.before).toBe(m.source.length);
    expect(r.after).toBe(l.source.length);
    expect(r.after).toBeLessThan(0.5 * r.before);
    expect(r.movedMm).toBeGreaterThan(0);
    expect(r.movedMm).toBeLessThanOrEqual(0.02);
    expect(Math.max(off(m, l), off(l, m))).toBeLessThanOrEqual(r.movedMm + 1e-6);
    expect(checkMesh(engine, l)).toMatchObject({ ready: true, issues: [] });
    expect(Math.abs(volume(l) / volume(m) - 1)).toBeLessThan(0.002);
  });

  it('leaves hairs thinner than the tolerance as they are, and makes the rest lighter all the same', () => {
    // As on a real figure: the library takes such a tip away whole, whatever number its triangles have.
    const m = hairy(connect(sphere(30, 160)), [500, 20000, 41000]), r = lighten(engine, m, null, sizes), l = r.mesh!;
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, issues: [] });
    expect(r.tries[0]).toMatchObject({ toleranceMm: 0.02, frozen: 0, failed: 'moved' });
    expect(r.tries[0]!.places).toBeGreaterThan(0);
    expect(r.toleranceMm).toBe(0.02);
    expect(r.after).toBeLessThan(0.5 * r.before);
    expect(Math.max(off(m, l), off(l, m))).toBeLessThanOrEqual(r.movedMm + 1e-6);
    expect(r.movedMm).toBeLessThanOrEqual(0.02);
    expect(checkMesh(engine, l)).toMatchObject({ ready: true, issues: [] });
    // Made again from what is saved, in one go; with other places left alone it is not the same.
    const again = { toleranceMm: r.toleranceMm, frozen: r.frozen, print: r.print, movedMm: r.movedMm }, b = lighten(engine, m, null, { ...sizes, again });
    expect(b.tries).toHaveLength(1);
    expect(b.mesh).toEqual(l);
    expect(lighten(engine, m, null, { ...sizes, again: { ...again, frozen: '' } })).toMatchObject({ mesh: null, reason: 'other' });
  });

  it('keeps a speck smaller than the tolerance with its colour, and makes the rest lighter all the same', () => {
    const plain = connect(sphere(30, 160)), m = hairy(plain, [20000], 0.005), size = (t: number): number => triangleArea(m.positions, m.indices, t);
    const speck = [...m.source.keys()].reduce((a, b) => (size(b) < size(a) ? b : a)), p = paint(m, (_, t) => (t === speck ? RED : t === speck - 6 || t === speck - 5 ? BLUE : WHITE)), r = lighten(engine, m, p, sizes), l = r.mesh!;
    // On the border of two other colours, so that its own border is not missed: only its area tells.
    expect(size(speck)).toBeLessThan(5e-4);
    expect(r.tries[0]!.failed).not.toBeNull();
    expect(r.toleranceMm).toBe(0.02);
    expect(r.after).toBeLessThan(0.5 * r.before);
    expect(areaOf(l, after(l, p.rgb), RED)).toBeCloseTo(size(speck), 9);
    expect(checkMesh(engine, l)).toMatchObject({ ready: true, issues: [] });
  });

  it('keeps a narrow stripe and a speck of a colour that is elsewhere too', () => {
    // Between two other colours: without it there is still an edge of colours at the same place, and most of the red is still there.
    const m = stripe(0.009), at = (t: number): RGB => middle(m, t), z = (t: number): number => at(t)[2];
    const p = paint(m, (_, t) => (z(t) > 15 || Math.abs(z(t)) < 0.0091 ? RED : z(t) > 0 ? WHITE : BLUE)), r = lighten(engine, m, p, sizes), l = r.mesh!, rgb = after(l, p.rgb);
    const narrow = (n: Local, look: Uint8Array): number => { let a = 0; for (let t = 0; t < n.source.length; t++) if (Math.abs(middle(n, t)[2]) < 1 && RED.every((v, k) => look[3 * t + k] === v)) a += triangleArea(n.positions, n.indices, t); return a; };
    expect(narrow(m, p.rgb)).toBeGreaterThan(3);
    expect(Math.abs(narrow(l, rgb) / narrow(m, p.rgb) - 1)).toBeLessThan(0.05);
    expect(r.after).toBeLessThan(0.7 * r.before);
    const n = hairy(connect(sphere(30, 160)), [20000], 0.005), size = (t: number): number => triangleArea(n.positions, n.indices, t), speck = [...n.source.keys()].reduce((a, b) => (size(b) < size(a) ? b : a));
    const q = paint(n, (_, t) => (t === speck || t < 3000 ? RED : t === speck - 6 || t === speck - 5 ? BLUE : WHITE)), b = lighten(engine, n, q, sizes), look = after(b.mesh!, q.rgb);
    const left = [...b.mesh!.source.keys()].filter((t) => RED.every((v, k) => look[3 * t + k] === v) && Math.hypot(...middle(b.mesh!, t).map((v, k) => v - middle(n, speck)[k]!)) < 0.01);
    expect(left.reduce((a, t) => a + triangleArea(b.mesh!.positions, b.mesh!.indices, t), 0)).toBeCloseTo(size(speck), 9);
  });

  it('does not let a thin wall pass through itself on a model that did so elsewhere', () => {
    // Two dents: one goes through the far side already, the other leaves a wall of 0.004 mm there.
    const m = connect(sphere(30, 150)), p = m.positions;
    for (let i = 0; i < p.length; i += 3) if (p[i + 2]! > 0) for (const [cx, gap, r0, r1] of [[-13, 0.004, 0.8, 7], [13, -3, 3, 9]] as const) {
      const d = Math.hypot(p[i]! - cx, p[i + 1]!), s = d <= r0 ? 0 : (d - r0) / (r1 - r0);
      if (d < r1) p[i + 2]! += (-Math.sqrt(900 - p[i]! ** 2 - p[i + 1]! ** 2) + gap - p[i + 2]!) * (1 - s * s * (3 - 2 * s));
    }
    const thin = (n: Local): number => crossings(n.positions, n.indices).filter((c) => c.depthMm > 1e-4 && middle(n, c.a)[0] < 0).length;
    expect(crossings(m.positions, m.indices).length).toBeGreaterThan(100);
    expect(thin(m)).toBe(0);
    const r = lighten(engine, m, null, sizes);
    expect(r.after).toBeLessThan(0.6 * r.before);
    expect(thin(r.mesh!)).toBe(0);
  });

  it('leaves only what is near a bad place alone, also after a larger tolerance failed everywhere', () => {
    // 150 hairs that only the largest tolerance takes away, and 3 that half of it takes too.
    const ball = connect(sphere(6, 90)), waist = [...ball.source.keys()].filter((t) => Math.abs(middle(ball, t)[2]) < 2.5), at = (i: number, n: number): number => waist[Math.floor(((i + 0.5) * waist.length) / n)]!;
    const few = [0, 1, 2].map((i) => at(i, 3) + 7), many = Array.from({ length: 150 }, (_, i) => at(i, 150)).filter((t) => !few.includes(t));
    const m = hairy(ball, [...many, ...few], undefined, 0.03, (t) => (few.includes(t) ? 0.006 : 0.018)), r = lighten(engine, m, null, sizes);
    expect(r.tries[0]).toMatchObject({ toleranceMm: 0.02, places: -1 });
    expect(r.toleranceMm).toBe(0.01);
    expect(r.tries.at(-1)!.frozen).toBeLessThan(0.1 * r.before);
    expect(r.after).toBeLessThan(0.6 * r.before);
  });

  it('keeps bodies that touch along an edge apart when it puts a hair back', () => {
    const a = fineBox(10, 16), b = fineBox(10, 16);
    for (let i = 0; i < b.positions.length; i += 3) {
      b.positions[i]! += 10;
      b.positions[i + 1]! += 10;
    }
    const m = connect(join(hairy(a, [1701], undefined, 0.03, 0.004), b));
    expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 2, issues: [] });
    const r = lighten(engine, m, null, sizes);
    expect(r.after).toBeLessThan(0.3 * r.before);
    expect(checkMesh(engine, r.mesh!)).toMatchObject({ ready: true, shells: 2, issues: [] });
    expect(Math.max(off(m, r.mesh!), off(r.mesh!, m))).toBeLessThanOrEqual(0.02);
  });

  it('leaves a hair with a narrow foot alone, instead of letting it come loose', () => {
    // Thin at the foot, wide above it: the library takes the foot away and the rest is a piece of its own. A part of the model that is
    // smaller than that piece is not taken for it.
    const speck = box(1, 1, 1, 40, 0, 0), m = connect(join(speck, hairy(connect(sphere(30, 100)), [21000], undefined, 0.002, 0.05, 6, 0.5))), r = lighten(engine, m, null, sizes);
    expect(r.tries.some((t) => t.failed === 'faults' && t.places > 0)).toBe(true);
    expect(r.toleranceMm).toBe(0.02);
    expect(r.after).toBeLessThan(0.7 * r.before);
    expect(checkMesh(engine, r.mesh!)).toMatchObject({ ready: true, shells: 2, issues: [] });
  });

  it('refuses a model that is not sound at the first try', () => {
    const r = lighten(engine, connect(join(sphere(10, 40), sphere(10, 40, [8, 0, 0]))), null, sizes);
    expect(r).toMatchObject({ mesh: null, reason: 'unsafe' });
    expect(r.tries).toHaveLength(1);
  });

  it('puts a triangle back where the library made two points of one', () => {
    // As it does where a side taken away pinches the surface together. Seen on a real figure; made by hand here.
    const m = connect(sphere(10, 12)), gone = 200, corner = m.indices[3 * gone + 1]!, beside = [...m.source.keys()].find((t) => t !== gone && [...m.indices.subarray(3 * t, 3 * t + 3)].includes(corner) && [...m.indices.subarray(3 * t, 3 * t + 3)].includes(m.indices[3 * gone + 2]!))!;
    const label = Uint32Array.from(m.source, (_, t) => FIRST_OWN + t), indices = m.indices.slice(), other = m.positions.length / 3;
    for (let i = 3 * beside; i < 3 * beside + 3; i++) if (indices[i] === corner) indices[i] = other;
    const made = { positions: Float32Array.from([...m.positions, ...m.positions.subarray(3 * corner, 3 * corner + 3)]), indices: indices.filter((_, i) => Math.floor(i / 3) !== gone), source: Int32Array.from(label).filter((_, t) => t !== gone) };
    const back = putBack(m, label, made);
    expect(edges(back.indices)).toMatchObject({ open: [], nonManifold: [], flipped: [], shells: 1 });
    expect([...back.source].sort((a, b) => a - b)).toEqual([...label]);
    expect(volume(back)).toBeCloseTo(volume(m), 6);
  });

  it('makes a saved step again whatever share is thought worth it now', () => {
    const m = connect(sphere(30, 100)), r = lighten(engine, m, null, sizes), again = { toleranceMm: r.toleranceMm, frozen: r.frozen, print: r.print, movedMm: r.movedMm };
    const keep = new Uint8Array(m.source.length).fill(1, 0, m.source.length / 2), p = { ...paint(m, () => WHITE), keep }, k = lighten(engine, m, p, sizes);
    expect(lighten(engine, m, null, { ...sizes, mostLeft: 0.01, again }).mesh).toEqual(r.mesh);
    expect(lighten(engine, m, p, { ...sizes, mostLeft: 0.4, again: { toleranceMm: k.toleranceMm, frozen: k.frozen, print: k.print, movedMm: k.movedMm } }).mesh).toEqual(k.mesh);
  });

  it('says at once that there is nothing to gain when nearly every triangle has several colours', () => {
    const m = fineBox(20, 10), r = lighten(engine, m, { ...paint(m, () => WHITE), keep: new Uint8Array(m.source.length).fill(1) }, sizes);
    expect(r).toMatchObject({ mesh: null, reason: 'nothing', tries: [], own: { painted: m.source.length, near: 0 } });
  });

  it('keeps sharp edges and corners exactly: a box of 9,600 triangles becomes one of a few', () => {
    const m = fineBox(20, 28), r = lighten(engine, m, null, sizes), l = r.mesh!;
    expect(r.after).toBeLessThan(60);
    expect(r.movedMm).toBeLessThan(1e-5);
    expect(volume(l)).toBeCloseTo(8000, 2);
    for (const x of [0, 20]) for (const y of [0, 20]) for (const z of [0, 20]) expect([...Array(l.positions.length / 3).keys()].some((i) => l.positions[3 * i] === x && l.positions[3 * i + 1] === y && l.positions[3 * i + 2] === z)).toBe(true);
  });

  it('keeps the border between two colours where it is, and both colours', () => {
    const m = connect(sphere(30, 160)), wave = ([x, y, z]: RGB): RGB => (z > 6 * Math.sin(4 * Math.atan2(y, x)) ? RED : BLUE), p = paint(m, wave), r = lighten(engine, m, p, sizes), l = r.mesh!, rgb = after(l, p.rgb);
    expect(r.after).toBeLessThan(0.7 * r.before);
    for (const c of [RED, BLUE]) expect(Math.abs(areaOf(l, rgb, c) / areaOf(m, p.rgb, c) - 1)).toBeLessThan(0.005);
    // The line where the colours meet stays: each point of the new one lies on the old one, as nearly as the surface may move.
    const border = (n: Local, look: Uint8Array): TriMesh => { const x: number[] = [], seen = new Map<string, number>(); n.indices.forEach((v, i) => { const w = n.indices[i - (i % 3) + ((i + 1) % 3)]!, t = Math.floor(i / 3), key = [v, w].sort((q, k) => q - k).join(), o = seen.get(key); if (o === undefined) seen.set(key, t); else if (look[3 * o] !== look[3 * t]) x.push(v, w, w); }); return { positions: n.positions, indices: Uint32Array.from(x) }; };
    const old = border(m, p.rgb), now = border(l, rgb), points = Float32Array.from([...now.indices].flatMap((v) => [...l.positions.subarray(3 * v, 3 * v + 3)]));
    expect(now.indices.length).toBeGreaterThan(60);
    expect(off({ positions: points, indices: now.indices }, old)).toBeLessThanOrEqual(r.movedMm + 1e-6);
    expect(r.movedMm).toBeLessThanOrEqual(0.02);
  });

  it('leaves a triangle with several colours painted on it as it is', () => {
    const m = fineBox(20, 10), keep = new Uint8Array(m.source.length), chosen = [3, 50, 51, 200];
    for (const t of chosen) keep[t] = 1;
    const r = lighten(engine, m, { ...paint(m, () => WHITE), keep }, sizes), l = r.mesh!;
    expect(r.after).toBeLessThan(0.3 * r.before);
    for (const t of chosen) expect([...l.source]).toContain(m.source[t]);
    // On a round surface too, where the points around it are placed anew.
    const ball = connect(sphere(30, 160)), some = ball.source.map((_, t) => (middle(ball, t)[2] > 25 && middle(ball, t)[2] < 28 ? 1 : 0)), b = lighten(engine, ball, { ...paint(ball, () => WHITE), keep: Uint8Array.from(some) }, sizes);
    expect(b.after).toBeLessThan(0.6 * b.before);
    const left = new Set(b.mesh!.source), kept = [...some.keys()].filter((t) => some[t]);
    expect(kept.length).toBeGreaterThan(1000);
    expect(kept.filter((t) => !left.has(ball.source[t]!))).toEqual([]);
  });

  // CX-35b, review 2: a speck could come back as a large patch.
  it('keeps a speck a speck: it neither goes nor becomes the colour of the surface around it', () => {
    const m = fineBox(40, 40), speck = 1234, near = [2, 3], p = paint(m, (_, t) => (t === speck ? RED : near.includes(t) ? [225, 240, 215] : WHITE)), r = lighten(engine, m, p, sizes), l = r.mesh!, rgb = after(l, p.rgb);
    expect(r.after).toBeLessThan(0.1 * r.before);
    expect(areaOf(l, rgb, RED)).toBeCloseTo(triangleArea(m.positions, m.indices, speck), 5);
    // Counted as a palette of 12 does, which drops so small a colour, nothing else changed either.
    const share = (n: Local, look: Uint8Array): number[] => paletteOf(n, look, 12).colours.map((c) => c.share);
    expect(share(l, rgb)).toHaveLength(share(m, p.rgb).length);
  });

  // CX-35b, review 2: simplified bodies could overlap when put back together.
  it('keeps shells that touch from reaching into each other, and parts cut by colour afterwards fit', () => {
    // A ball in a socket: the inside of the outer shell is the ball's own surface, turned over.
    const n = 120, inner = sphere(15, n), outer = sphere(20, n), wall: TriMesh = { positions: inner.positions, indices: inner.indices.map((_, i, x) => x[i - (i % 3) + [0, 2, 1][i % 3]!]!) };
    const m = connect(join(inner, outer, wall));
    const own: Local = edges(m.indices).shells === 3 ? m : { ...join(inner, outer, wall), source: Int32Array.from({ length: m.source.length }, (_, t) => t) };
    expect(edges(own.indices).shells).toBe(3);
    const r = lighten(engine, own, null, sizes), l = r.mesh!;
    expect(r.after).toBeLessThan(0.85 * r.before); // the outside only
    const e = edges(l.indices), shell = (keep: (s: number) => boolean): Local => connect({ positions: l.positions, indices: Uint32Array.from([...l.source.keys()].filter((t) => keep(e.shell[t]!)).flatMap((t) => [...l.indices.subarray(3 * t, 3 * t + 3)])) });
    // Largest first: the outside, the ball, and the inside of the socket, which is the ball's surface turned over.
    const size = [0, 1, 2].map((s) => volume(shell((o) => o === s))), order = [0, 1, 2].sort((a, c) => size[c]! - size[a]!), [skin, ball, hollow] = order as [number, number, number];
    expect(size[ball]! + size[hollow]!).toBeCloseTo(0, 3);
    expect(overlapping(engine, own, [shell((s) => s === ball), shell((s) => s === skin || s === hollow)])).toBe(false);

    const b = connect(sphere(30, 100)), p = paint(b, ([x, , z]) => (z > 18 ? RED : x > 20 ? WHITE : BLUE)), k = lighten(engine, b, p, sizes).mesh!, rgb = after(k, p.rgb);
    const mask = (c: RGB): string => packChoice(k, Uint8Array.from(k.source, (_, t) => (c.every((v, i) => rgb[3 * t + i] === v) ? 1 : 0)));
    const parts = cutColours(engine, k, [mask(RED), mask(WHITE)]);
    expect(parts).toHaveLength(3);
    expect(overlapping(engine, k, parts.map((q) => q.mesh))).toBe(false);
    expect(parts.reduce((v, q) => v + volume(q.mesh), 0)).toBeCloseTo(volume(k), 1);
  });

  // CX-35b, review 2: a step could replay onto other triangles when the paint could not be read.
  it('gives exactly the same again, and tells when it is not the same', () => {
    const m = connect(ring(20, 6, 400, 160)), p = paint(m, ([x]) => (x > 0 ? RED : BLUE)), a = lighten(engine, m, p, sizes), saved = { ...sizes, again: { toleranceMm: a.toleranceMm, frozen: a.frozen, print: a.print, movedMm: a.movedMm } }, b = lighten(engine, m, p, saved);
    expect(b.mesh).toEqual(a.mesh);
    expect(b.print).toBe(a.print);
    expect(a.print).toMatch(/^[0-9a-f]{16}$/);
    expect(b.movedMm).toBe(a.movedMm);
    expect(lighten(engine, m, null, saved)).toMatchObject({ mesh: null, reason: 'other' }); // the paint not read
    expect(lighten(engine, m, paint(m, ([x]) => (x > 1 ? RED : BLUE)), saved)).toMatchObject({ mesh: null, reason: 'other' });
  });

  it('keeps thin walls apart, and gives nothing rather than less than it was', () => {
    // Two boxes nearer each other than the surface may move, and one with nothing to take away.
    const pair = connect(join(fineBox(10, 12), { ...fineBox(10, 12), positions: fineBox(10, 12).positions.map((v, i) => (i % 3 ? v : v + 10.01)) })), r = lighten(engine, pair, null, sizes);
    expect(edges(r.mesh!.indices).shells).toBe(2);
    expect(checkMesh(engine, r.mesh!).issues).toEqual([]);
    expect(lighten(engine, connect(box(10, 10, 10)), null, sizes)).toMatchObject({ mesh: null, reason: 'nothing', before: 12 });
    // An open model is not taken.
    const open = connect(box(10, 10, 10));
    expect(lighten(engine, { ...open, indices: open.indices.slice(3), source: open.source.slice(1) }, null, sizes)).toMatchObject({ mesh: null, reason: 'unsafe' });
  });

  it('takes a ball of 320,000 triangles in seconds', () => {
    const m = connect(sphere(40, 283)), p = paint(m, ([, , z]) => (z > 10 ? RED : BLUE)), held = engineBytes(engine), start = performance.now(), r = lighten(engine, m, p, sizes), ms = performance.now() - start;
    console.log(`lighten ${r.before} -> ${r.after}, moved ${r.movedMm.toFixed(4)} mm, ${ms.toFixed(0)} ms, library ${(held / 2 ** 20).toFixed(0)} -> ${(engineBytes(engine) / 2 ** 20).toFixed(0)} MiB`);
    expect(r.after).toBeLessThan(0.15 * r.before);
    expect(ms).toBeLessThan(40_000);
  });
});

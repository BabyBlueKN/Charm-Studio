import { expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { box, join } from '../test/shapes';
import { cutCheck } from './cutCheck';

const limits = splitterDefaults.cutCheck;
function sheet(cols: number, rows: number, width = 1) {
  const positions = new Float32Array(3 * (cols + 1) * (rows + 1)), indices = new Uint32Array(6 * cols * rows);
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
    const a = y * (cols + 1) + x, b = a + cols + 1;
    positions[3 * a] = x;
    positions[3 * a + 1] = y * width;
    if (x < cols && y < rows) indices.set([a, a + 1, b, b, a + 1, b + 1], 6 * (y * cols + x));
  }
  const source = Int32Array.from({ length: indices.length / 3 }, (_, i) => i);
  return { positions, indices, source };
}
function row(cols: number, width: number) {
  const m = sheet(cols, 3, width), colors = m.source.map((t) => Number(t >= cols * 2));
  const part = (group: number, a: number, b: number) => ({ group, mesh: { ...m, indices: m.indices.slice(a * 3, b * 3), source: m.source.slice(a, b) } });
  return cutCheck(m, [part(0, 0, 4 * cols), part(1, 4 * cols, 6 * cols)], { areas: [{ mesh: m, on: colors, group: 1 }] }, limits);
}
it('counts the first row by width, even when its centre is inside the tolerance', () => {
  expect(row(12, 0.4).patches[0]?.mm2).toBeCloseTo(4.8);
  expect(row(12, 0.2).patches).toHaveLength(0);
});
it('locates six square millimetres left on the other part', () => {
  const r = row(6, 1);
  expect(r.patches).toMatchObject([{ from: 1, to: 0, mm2: 6, widthMm: 1, part: 0 }]);
  expect(r.missingMm2).toBe(0);
});
it('measures only the strip across a plane, even when a triangle center misses it', () => {
  const m = sheet(8, 1, 10);
  for (const group of [1, -1]) {
    const r = cutCheck(m, [{ group, mesh: m }], {
      plane: { normal: [0, 2, 0], point: [0, group === 1 ? 4 : 6, 0] },
      seen: () => new Uint8Array(m.source.length).fill(1),
    }, limits);
    expect(r.patches).toMatchObject([{ from: -group, to: group, mm2: expect.closeTo(32), widthMm: 4 }]);
  }
});
it('does not join places along a plane by a rim that is hardly across', () => {
  const across = (depth: (x: number) => number) => {
    const m = sheet(60, 2);
    for (let x = 0; x <= 60; x++) m.positions[3 * x + 1] = -depth(x);
    return cutCheck(m, [{ group: 1, mesh: m }], { plane: { normal: [0, 1, 0], point: [0, 0, 0] } }, limits).patches.map((p) => p.mm2);
  };
  // One small tip on a rim that is 0.08 mm across all round.
  const tip = across((x) => (x === 30 ? 0.4 : 0.08));
  expect(tip).toHaveLength(1);
  expect(tip[0]).toBeLessThan(0.6);
  // Two dents, and between them nothing but rounding.
  expect(across((x) => ((x >= 8 && x <= 12) || (x >= 48 && x <= 52) ? 0.6 : 1e-6))).toEqual([expect.closeTo(3, 1), expect.closeTo(3, 1)]);
});
it('counts only the fraction beyond a drawn line through the first row', () => {
  const m = sheet(6, 2, 2);
  const parts = [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s) => Number(s >= 12) === group ? s : -1) } }));
  const r = cutCheck(m, parts, { line: [[0, 1, 0], [6, 1, 0]], open: true }, limits);
  expect(r.patches).toMatchObject([{ from: 1, to: 0, mm2: 6, widthMm: 1 }]);
});
it('keeps separate patches in both directions and finds skin on neither part', () => {
  const m = sheet(6, 4), colors = m.source.map((s) => Number(s >= 24));
  const parts = [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s) => s < 2 || Number(s < 12 || s >= 36) !== group ? -1 : s) } }));
  const r = cutCheck(m, parts, { areas: [{ mesh: m, on: colors, group: 1 }] }, limits);
  expect(r.missingMm2).toBe(1);
  expect(r.patches).toEqual(expect.arrayContaining([expect.objectContaining({ from: 1, to: 0 }), expect.objectContaining({ from: 0, to: 1 })]));
});
it('locates a detached sliver by volume, including when it shares a mesh with the main part', () => {
  const m = join(box(10, 10, 10), box(0.5, 0.5, 2, 12)), mesh = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
  const report = cutCheck(mesh, [{ mesh, group: 1 }], {}, limits);
  expect(report.slivers).toHaveLength(1);
  expect(report.slivers[0]?.mm3).toBeCloseTo(0.5);
  expect(report.slivers[0]?.centre[0]).toBeGreaterThan(11);
});
it('keeps a 3 mm jump over five percent of seam length despite uneven triangulation', () => {
  const m = sheet(2, 2);
  m.positions.forEach((v, i) => { if (i % 3 === 0 && v === 2) m.positions[i] = 20; });
  const source = m.source.map((v) => v < 4 ? v : -1);
  const r = cutCheck(m, [{ mesh: { ...m, source }, group: 0 }], { line: [[0, 4, 0], [1, 4, 0], [1, 1, 0], [20, 1, 0]], open: true }, limits);
  expect(r.max?.mm).toBeCloseTo(1);
  const jump = sheet(2, 2);
  jump.positions.forEach((v, i) => { if (i % 3 === 0) jump.positions[i] = v === 2 ? 100 : v * 5; });
  const j = cutCheck(jump, [{ mesh: { ...jump, source }, group: 0 }], { line: [[0, 4, 0], [5, 4, 0], [5, 1, 0], [100, 1, 0]], open: true }, limits);
  expect(j.max?.mm).toBe(3);
  expect(j.max?.centre[0]).toBeLessThanOrEqual(2);
  expect(j.p95?.mm).toBeLessThan(0.11);
});
it('measures a clean split of 600,000 triangles with an indexed color border', () => {
  const m = sheet(600, 500, 0.2), half = 300000, colors = m.source.map((t) => Number(t >= half));
  const parts = [0, 1].map((group) => {
    const a = half * group, b = a + half;
    const source = new Int32Array(half + 1200).fill(-1), indices = new Uint32Array(3 * source.length);
    source.set(m.source.subarray(a, b));
    indices.set(m.indices.subarray(3 * a, 3 * b));
    indices.set(m.indices.subarray(3 * (group ? half - 1200 : half), 3 * (group ? half : half + 1200)), 3 * half);
    return { group, mesh: { ...m, indices, source } };
  });
  const start = performance.now(), r = cutCheck(m, parts, { areas: [{ mesh: m, on: colors, group: 1 }] }, limits);
  console.log('600k cut check, ms', performance.now() - start);
  expect(r.max?.mm).toBeCloseTo(0);
  expect(r).toMatchObject({ missingMm2: 0, patches: [], slivers: [], fallbacks: [] });
}, 30000);

/** A sheet cut along a line at 2 mm, but `mm` too low between two places along it. */
function strayed(mm: number, from: number, to: number) {
  const m = sheet(40, 8, mm), half = 4;
  const on = m.source.map((t) => Number(Math.floor(t / 80) >= half));
  const goes = m.source.map((t) => { const y = Math.floor(t / 80), x = Math.floor((t % 80) / 2); return Number(y >= half - Number(x >= from && x < to)); });
  const parts = [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s, t) => (goes[t] === group ? s : -1)) } }));
  return cutCheck(m, parts, { areas: [{ mesh: m, on, group: 1 }] }, limits);
}
it('tells a seam that lies 0.5 mm off over a few millimeters, by how long that is', () => {
  const r = strayed(0.5, 10, 14);
  expect(r.off?.mm).toBeCloseTo(0.5);
  expect(r.off?.lengthMm).toBeGreaterThan(limits.runMm);
  expect(r.off?.lengthMm).toBeLessThan(5);
  expect(r.off?.centre[0]).toBeGreaterThanOrEqual(10);
  expect(r.off?.centre[0]).toBeLessThanOrEqual(14);
  // One tooth is no seam that strayed, however far it is, and a little off all along is none either.
  expect(strayed(0.9, 10, 11).off!.lengthMm).toBeLessThan(limits.runMm);
  expect(strayed(0.35, 0, 40).off).toBeNull();
});
/** Skin of the rest, 12 by 6 mm, whose upper half comes off along the line at 3 mm. `bare`: triangles that are cut face, on the rest and on what comes off. */
function besides(line: boolean, bare: (group: number, t: number) => boolean) {
  const m = sheet(48, 24, 0.25), positions = m.positions.map((v, i) => (i % 3 ? v : v / 4)), all = { ...m, positions }, on = m.source.map((t) => Number(t >= 48 * 24));
  const parts = [0, 1].map((group) => ({ group, mesh: { ...all, source: m.source.map((s, t) => (on[t] === group && !bare(group, t) ? s : -1)) } }));
  return cutCheck(all, parts, line ? { line: [[0, 3, 0], [12, 3, 0]], open: true } : { areas: [{ mesh: all, on, group: 1 }] }, limits);
}
const square = (t: number, col: number, line: number, wide: number) => { const x = Math.floor((t % 96) / 2), y = Math.floor(t / 96); return x >= col && x < col + wide && y >= line && y < line + wide; };
it('does not take a closed crease in the skin for seam, however far it is from the line', () => {
  // Six creases, each 1 mm round, 2 mm from the line: 6 of 30 mm of rim, so more than 5 % of it.
  const crease = (group: number, t: number) => !group && [4, 10, 16, 22, 28, 34].some((x) => square(t, x, 3, 1));
  for (const line of [false, true]) {
    const r = besides(line, crease), clean = besides(line, () => false);
    expect([r.p95!.mm, r.max!.mm, r.off, r.patches]).toEqual([clean.p95!.mm, clean.max!.mm, null, clean.patches]);
  }
  // One that is as long as what is told of a seam stays seam.
  expect(besides(false, (group, t) => !group && square(t, 10, 2, 4)).off?.lengthMm).toBeCloseTo(4);
});
it('keeps the warning of a small part that was cut beside its line', () => {
  // Asked for: a button of 0.5 by 0.5 mm. It was cut 1 mm beside that, so its whole seam, 2 mm round, lies off the line, on it and on the rest.
  const m = sheet(48, 24, 0.25), all = { ...m, positions: m.positions.map((v, i) => (i % 3 ? v : v / 4)) }, on = m.source.map((t) => Number(square(t, 10, 10, 2)));
  const parts = [0, 1].map((group) => ({ group, mesh: { ...all, source: m.source.map((s, t) => (Number(square(t, 15, 10, 2)) === group ? s : -1)) } }));
  const r = cutCheck(all, parts, { areas: [{ mesh: all, on, group: 1 }] }, limits);
  expect(r.p95!.mm).toBeGreaterThan(limits.spreadMm);
  expect(r.off?.lengthMm).toBeCloseTo(2);
});
it('keeps that warning also when room was left round the part', () => {
  // The same button of 0.5 by 0.5 mm, 1 mm beside its place, with the two sides of its seam 0.5 mm apart.
  const m = sheet(48, 24, 0.25), all = { ...m, positions: m.positions.map((v, i) => (i % 3 ? v : v / 4)) }, on = m.source.map((t) => Number(square(t, 10, 10, 1)));
  const parts = [0, 1].map((group) => ({ group, mesh: { ...all, source: m.source.map((s, t) => ((group ? square(t, 16, 10, 2) : !square(t, 16, 10, 2)) ? s : -1)) } }));
  parts[1]!.mesh = { ...parts[1]!.mesh, positions: all.positions.map((v, i) => (i % 3 === 2 ? v - 0.5 : v)) };
  const told = (gapMm: number) => cutCheck(all, parts, { areas: [{ mesh: all, on, group: 1 }], gapMm }, limits).off?.lengthMm ?? 0;
  expect([told(0), told(0.3)]).toEqual([0, expect.closeTo(2)]);
});
it('reports skin inside a small ring on the cut face as a scrap', () => {
  const m = sheet(48, 24, 0.25), all = { ...m, positions: m.positions.map((v, i) => i % 3 ? v : v / 4) };
  const mesh = { ...all, source: m.source.map((t) => t < 48 * 24 || square(t, 20, 18, 1) ? t : -1) };
  const r = cutCheck(all, [{ group: 0, mesh }], { line: [[0, 3, 0], [12, 3, 0]], open: true }, limits);
  expect(r.holes).toEqual([]);
  expect(r.scraps).toMatchObject([{ part: 0, aroundMm: 1, centre: [5.125, 4.625, 0] }]);
  expect(r.off).toBeNull();
});
it('tells a small hole that a pocket broke through the skin, and does not take it for a crease or for seam', () => {
  // The rest: skin of 12 by 3 mm, its cut face along the line at 3 mm, and 1 mm under the skin the floor of the joint. From there a square hole of 0.25 mm goes up through the skin.
  const m = sheet(48, 24, 0.25), all = { ...m, positions: m.positions.map((v, i) => (i % 3 ? v : v / 4)) }, half = 48 * 12, at = (x: number, y: number, low: number): number => low * 49 * 13 + 49 * y + x;
  const positions = [0, 1].flatMap((low) => Array.from({ length: 49 * 13 }, (_, i) => [(i % 49) / 4, Math.floor(i / 49) / 4, -low]).flat()), indices: number[] = [], source: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, s = -1) => { indices.push(a, b, d, d, b, c); source.push(s, s < 0 ? -1 : s + 1); };
  const rest = (through: boolean) => {
    indices.length = source.length = 0;
    for (let y = 0; y < 12; y++) for (let x = 0; x < 48; x++) {
      const [a, b, c, d] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as [number, number][], hole = x === 20 && y === 4, top = (q: [number, number]) => at(...q, 0), low = (q: [number, number]) => at(...q, 1);
      if (hole && through) for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]] as const) quad(top(p!), top(q!), low(q!), low(p!));
      else { quad(top(a!), top(b!), top(c!), top(d!), hole ? -1 : 2 * (48 * y + x)); quad(low(d!), low(c!), low(b!), low(a!)); }
      if (y === 11) quad(top(d!), top(c!), low(c!), low(d!));
    }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(source) };
  };
  const check = (through: boolean, seen = 1) => cutCheck(all, [{ group: 0, mesh: rest(through) }, { group: 1, mesh: { ...all, source: m.source.map((s) => (s >= 2 * half ? s : -1)) } }], { line: [[0, 3, 0], [12, 3, 0]], open: true, seen: () => new Uint8Array(m.source.length).fill(seen) }, limits);
  const hole = check(true), crease = check(false);
  expect(hole.holes).toMatchObject([{ part: 0, aroundMm: 1 }]);
  expect(hole.holes[0]!.centre).toEqual([expect.closeTo(5.125, 1), expect.closeTo(1.125, 1), expect.closeTo(0, 1)]);
  expect([hole.off, hole.p95!.mm]).toEqual([null, crease.p95!.mm]);
  expect([crease.holes, check(true, 0).holes]).toEqual([[], []]);
  // One that is narrower than the finest line closes in the print.
  positions.forEach((v, i) => { positions[i] = v * 0.5; });
  expect(cutCheck({ ...all, positions: all.positions.map((v) => v * 0.5) }, [{ group: 0, mesh: rest(true) }], { line: [[0, 1.5, 0], [6, 1.5, 0]], open: true }, limits).holes).toEqual([]);
});
it('holds the seam against the even line it was cut along, also where that divides the triangles of the color', () => {
  // The color ends in teeth 2 mm high; the cut goes straight through the middle of them.
  const p = (x: number, y: number): [number, number, number] => [x, y, 0], old: number[] = [], fine: number[] = [], source: number[] = [], on: number[] = [];
  for (let x = 0; x < 20; x += 2) for (const [i, [a, b, c]] of [[p(x, 0), p(x + 2, 0), p(x + 1, 2)], [p(x + 2, 0), p(x + 3, 2), p(x + 1, 2)]].entries()) {
    const id = x + i, h = (q: number[], r: number[]) => q.map((v, k) => (v + r[k]!) / 2), all = i ? [[b, c, h(a!, b!)], [c, h(a!, c!), h(a!, b!)], [a, h(a!, b!), h(a!, c!)]] : [[a, b, h(b!, c!)], [a, h(b!, c!), h(a!, c!)], [c, h(a!, c!), h(b!, c!)]];
    old.push(...a!, ...b!, ...c!);
    for (const t of all) { fine.push(...t.flat() as number[]); source.push(id); on.push(Number(t.reduce((q, v) => q + v![1]!, 0) / 3 > 1)); }
  }
  const mesh = (list: number[], source: number[]) => {
    const at = new Map<string, number>(), positions: number[] = [], indices: number[] = [];
    for (let i = 0; i < list.length; i += 3) { const k = list.slice(i, i + 3).join(); if (!at.has(k)) { at.set(k, positions.length / 3); positions.push(...list.slice(i, i + 3)); } indices.push(at.get(k)!); }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), source: Int32Array.from(source) };
  };
  const before = mesh(old, [...Array(20).keys()]), even = mesh(fine, source), ragged = before.source.map((s) => s % 2);
  const parts = [0, 1].map((group) => ({ group, mesh: { ...even, source: even.source.map((s, t) => (on[t] === group ? s : -1)) } }));
  const r = cutCheck(before, parts, { areas: [{ mesh: even, on, group: 1 }] }, limits);
  expect(r.max?.mm).toBeCloseTo(0);
  expect(r).toMatchObject({ off: null, patches: [], slivers: [] });
  expect(r.missingMm2).toBeCloseTo(0);
  // Against the color itself the same cut lies off nearly everywhere.
  expect(cutCheck(before, parts, { areas: [{ mesh: before, on: ragged, group: 1 }] }, limits).patches.length).toBeGreaterThan(0);
});
it('counts of a patch only what shows', () => {
  const m = sheet(6, 4), on = m.source.map((s) => Number(s >= 24)), parts = [{ group: 0, mesh: m }];
  const patch = (seen: (t: number) => boolean) => cutCheck(m, parts, { areas: [{ mesh: m, on, group: 1 }], seen: () => Uint8Array.from(m.source, (t) => Number(seen(t))) }, limits).patches;
  expect(patch(() => true)).toMatchObject([{ mm2: 12 }]);
  expect(patch((t) => t < 34)).toMatchObject([{ mm2: 5 }]);
  expect(patch((t) => t < 24)).toEqual([]);
  const gone = (seen: number) => cutCheck(m, [{ group: 0, mesh: { ...m, source: m.source.map((s) => (s < 30 ? s : -1)) } }], { seen: () => new Uint8Array(48).fill(seen) }, limits);
  expect(gone(1).missingMm2).toBe(9);
  expect(gone(0)).toMatchObject({ missingMm2: 0, missing: null });
});
it('tells a hole in the skin, and not a thin line of skin that is gone along the seam', () => {
  const m = sheet(80, 8, 0.1), gone = (yes: (x: number, y: number) => boolean) => cutCheck(m, [{ group: 0, mesh: { ...m, source: m.source.map((s) => (yes(Math.floor((s % 160) / 2), Math.floor(s / 160)) ? -1 : s)) } }], {}, limits);
  expect(gone((_, y) => y === 4)).toMatchObject({ missingMm2: 0, missing: null });
  const hole = gone((x, y) => y === 4 || (x < 10 && y > 0));
  expect(hole.missingMm2).toBeCloseTo(14);
  expect(hole.missing).toBeTruthy();
});
it('leaves out what was filled behind a part with a flat back, and tells the same fault where it shows or something else hides it', () => {
  // Skin of the rest, 12 by 6 mm, and over its left half, 2 mm higher, the petal of a part. Beside that hangs something of the rest.
  const rest = sheet(12, 6), n = rest.positions.length / 3, k = rest.source.length, lid = sheet(6, 6), up = (dx: number) => lid.positions.map((v, i) => v + [dx, 0, 2][i % 3]!);
  const petal = up(0), other = up(6), m = {
    positions: Float32Array.from([...rest.positions, ...petal, ...other]),
    indices: Uint32Array.from([...rest.indices, ...lid.indices.map((v) => v + n), ...lid.indices.map((v) => v + n + petal.length / 3)]),
    source: Int32Array.from({ length: k + 2 * lid.source.length }, (_, t) => t),
  };
  const on = m.source.map((t) => Number(t >= k && t < k + lid.source.length)), x = (t: number) => Math.floor((t % 24) / 2), y = (t: number) => Math.floor(t / 24);
  const check = (gone: (t: number) => boolean, filled?: [number, number, number]) => cutCheck(m, [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s, t) => (on[t] === group && !(t < k && gone(t)) ? s : -1)) } })), { areas: [{ mesh: m, on, group: 1 }], line: [[0, 0, 2], [6, 0, 2], [6, 6, 2], [0, 6, 2]], along: [0, 0, 1], ...(filled && { filled }) }, limits);
  const left = (t: number) => x(t) >= 2 && x(t) < 4 && y(t) >= 2 && y(t) < 4, right = (t: number) => x(t) >= 8 && x(t) < 10 && y(t) >= 2 && y(t) < 4;
  expect(check(left)).toMatchObject({ missingMm2: 4, off: { mm: expect.any(Number) } });
  expect(check(left, [0, 0, 1])).toMatchObject({ missingMm2: 0, missing: null, off: null });
  // Seen from the other side nothing stands before it, and on the right it is not the part that does.
  expect(check(left, [0, 0, -1]).missingMm2).toBe(4);
  expect(check(right, [0, 0, 1])).toMatchObject({ missingMm2: 4, off: { mm: expect.any(Number) } });
});
it('a thicker wall may cover skin of its own part, and not that of the rest', () => {
  // Skin of 12 by 6 mm, the left half is chosen. A block of the chosen part covers 2 by 2 mm of it, on either half.
  const m = sheet(12, 6), n = m.positions.length / 3, on = m.source.map((t) => Number(t % 24 < 12)), check = (from: number, covered?: true) => {
    const under = (t: number) => t % 24 >= 2 * from && t % 24 < 2 * from + 4 && t >= 48 && t < 96, wall = box(2, 2, 2, from, 2, -1);
    const parts = [0, 1].map((group) => {
      const mine = { ...m, source: m.source.map((s, t) => (on[t] === group && !under(t) ? s : -1)) };
      return { group, mesh: group ? { positions: Float32Array.from([...mine.positions, ...wall.positions]), indices: Uint32Array.from([...mine.indices, ...Array.from(wall.indices, (v) => v + n)]), source: Int32Array.from([...mine.source, ...new Array<number>(wall.indices.length / 3).fill(-1)]) } : mine };
    });
    return cutCheck(m, parts, { areas: [{ mesh: m, on, group: 1 }], ...(covered && { covered }) }, limits).missingMm2;
  };
  expect([check(2), check(2, true)]).toEqual([4, 0]);
  expect([check(8), check(8, true)]).toEqual([4, 4]);
});
it('keeps quiet about a sliver that no nozzle can print', () => {
  const m = join(box(10, 10, 10), box(0.2, 0.2, 0.14, 12)), mesh = { ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, t) => t) };
  expect(cutCheck(mesh, [{ mesh, group: 1 }], {}, limits).slivers).toEqual([]);
});
it('lets skin inside the seen outline of a mark go along, and one behind a lip stay, but tells what of a mark stayed', () => {
  // Asked for: the upper half of the sheet. The outline takes in the two rows under it.
  const m = sheet(6, 4), on = m.source.map((s) => Number(s >= 24)), way: [number, number, number] = [0, 0, 1];
  const box4 = (low: number): [number, number, number][] => [[0, low, 0], [6, low, 0], [6, 4, 0], [0, 4, 0]];
  const told = (from: number, area: object, outline: [number, number, number][]) => cutCheck(m, [0, 1].map((group) => ({ group, mesh: { ...m, source: m.source.map((s) => (Number(s >= from) === group ? s : -1)) } })),
    { areas: [{ mesh: m, on, group: 1, ...area }], along: way, line: outline }, limits).patches.map(({ from: a, to, mm2 }) => [a, to, mm2]);
  expect(told(12, {}, box4(2))).toEqual([[0, 1, 6]]);
  expect(told(12, { within: { outline: box4(1), way } }, box4(2))).toEqual([]);
  expect(told(36, { within: { outline: box4(1), way } }, box4(2))).toEqual([[1, 0, 6]]);
  expect(told(36, { under: { outline: box4(3), way } }, box4(2))).toEqual([]);
});

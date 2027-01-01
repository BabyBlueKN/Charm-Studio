import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { finDefaults as F, finHoldDefaults as H } from '@charm-studio/defaults';
import { buildFigureProject, finFor, finsAlone, finsFor, isColumn, onEdge, type Fin, type FinAt, type FigurePart } from '../src';

const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const INDICES = Uint32Array.from(quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]));
/** A post that stands on the plate from (0, 0) to (wide, wide). */
const post = (wide = 6, high = 60) => ({ positions: Float64Array.from([[0, 0, 0], [wide, 0, 0], [wide, wide, 0], [0, wide, 0], [0, 0, high], [wide, 0, high], [wide, wide, high], [0, wide, high]].flat()), indices: INDICES });
/** A block 10 mm deep whose face at x = `wide` leans over by `by` on its way up: outward when above 0, back when below. */
const leaning = (by: number, high = 40, wide = 12) => ({ positions: Float64Array.from([[0, -5, 0], [wide, -5, 0], [wide, 5, 0], [0, 5, 0], [by, -5, high], [wide + by, -5, high], [wide + by, 5, high], [by, 5, high]].flat()), indices: INDICES });
const LAYERS = { firstMm: 0.2, layerMm: 0.2 };
/** A board that stands on its long thin side: `long` along x, `thick` along y. */
const board = (long: number, thick: number, high: number) => ({ positions: Float64Array.from([[0, 0, 0], [long, 0, 0], [long, thick, 0], [0, thick, 0], [0, 0, high], [long, 0, high], [long, thick, high], [0, thick, high]].flat()), indices: INDICES });
/**
 * A shallow bowl on its edge: round, `wide` across, its wall `thick`. It opens toward -y and bulges toward +y by `deep`, and stands on the lowest point of its rim.
 * `inside`: 1 for each triangle of the hollow side.
 */
function bowl(wide = 87, deep = 15, thick = 2, round = 96, rings = 24) {
  const R = wide / 2, profile: [number, number][] = [];
  for (let j = 0; j <= rings; j++) { const r = (R * j) / rings; profile.push([r, deep * (1 - (r / R) ** 2)]); }
  for (let j = rings; j >= 0; j--) { const r = (R * j) / rings; profile.push([r, deep * (1 - (r / R) ** 2) - thick]); }
  const positions: number[] = [], indices: number[] = [], inside: number[] = [], m = profile.length;
  for (let i = 0; i < round; i++) { const w = (2 * Math.PI * i) / round; for (const [r, y] of profile) positions.push(r * Math.cos(w), y, R + r * Math.sin(w)); }
  // Not the piece of the outline that lies on the axis.
  for (let i = 0; i < round; i++) for (let j = 0; j + 1 < m; j++) {
    const a = i * m + j, b = i * m + j + 1, c = ((i + 1) % round) * m + j + 1, d = ((i + 1) % round) * m + j;
    indices.push(a, b, c, a, c, d); inside.push(j > rings ? 1 : 0, j > rings ? 1 : 0);
  }
  // Its skin looks outward: turned round where the volume counts below 0.
  let six = 0;
  for (let q = 0; q < indices.length; q += 3) { const [a, b, c] = [3 * indices[q]!, 3 * indices[q + 1]!, 3 * indices[q + 2]!]; six += positions[a]! * (positions[b + 1]! * positions[c + 2]! - positions[b + 2]! * positions[c + 1]!) - positions[a + 1]! * (positions[b]! * positions[c + 2]! - positions[b + 2]! * positions[c]!) + positions[a + 2]! * (positions[b]! * positions[c + 1]! - positions[b + 1]! * positions[c]!); }
  if (six < 0) for (let q = 0; q < indices.length; q += 3) [indices[q + 1], indices[q + 2]] = [indices[q + 2]!, indices[q + 1]!];
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices), inside: Uint8Array.from(inside) };
}
/** The same shape laid down: turned a quarter about x, its lowest point on the plate. */
function lying<T extends { positions: Float64Array }>(m: T): T {
  const p = Float64Array.from(m.positions); let low = Infinity;
  for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]!, z = p[i + 2]!; p[i + 1] = -z; p[i + 2] = y; low = Math.min(low, y); }
  for (let i = 2; i < p.length; i += 3) p[i]! -= low;
  return { ...m, positions: p };
}

/** Every corner of the fin as: along `out` from `at`, across, and up. */
function seen(fin: Fin, at: FinAt): [number, number, number][] {
  const p = fin.mesh.positions, long = Math.hypot(at.out[0], at.out[1]), ox = at.out[0] / long, oy = at.out[1] / long, all: [number, number, number][] = [];
  for (let i = 0; i < p.length; i += 3) { const dx = p[i]! - at.x, dy = p[i + 1]! - at.y; all.push([dx * ox + dy * oy, dy * ox - dx * oy, p[i + 2]!]); }
  return all;
}

describe('the fin with level tines', () => {
  it('stands beside a post with its room, and only the tines reach the post', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, fin = finFor(post(), at, LAYERS, F)!, all = seen(fin, at);
    // The first tine has its top at 2 mm, then one every 4 mm up to 0.8 of the height.
    expect(fin.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46]);
    for (const t of fin.tines) { expect(t.at[0]).toBeCloseTo(3); expect(t.at[1]).toBeCloseTo(6); expect(t.from[1]).toBeCloseTo(6 + F.gapMm); expect(t.spanMm).toBeCloseTo(F.gapMm); expect(t.layers).toBe(2); }
    expect(fin.highMm).toBeCloseTo(46 + F.overMm);
    expect(Math.max(...all.map((v) => v[2]))).toBeCloseTo(fin.highMm);
    expect(Math.min(...all.map((v) => v[2]))).toBeCloseTo(0);
    // Nearer to the post than the room there is nothing but the tines: as wide as a tine, in the two layers below each top, and 0.6 mm into the post.
    const near = all.filter((v) => v[0] < F.gapMm - 1e-6);
    expect(near.length).toBeGreaterThan(0);
    for (const [, across, up] of near) { expect(Math.abs(across)).toBeLessThanOrEqual(F.tine.wideMm / 2 + 1e-9); expect(fin.tines.some((t) => up <= t.at[2] + 1e-9 && up >= t.at[2] - F.tine.highMm - 1e-9)).toBe(true); }
    expect(Math.min(...all.map((v) => v[0]))).toBeCloseTo(-F.tine.intoMm);
    // Two lines thick, apart from its foot.
    for (const [, across, up] of all) if (up > F.base.highMm + 1e-9 && Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(Math.abs(across)).toBeCloseTo(F.thickMm / 2);
    expect(fin.touchMm2).toBeCloseTo(12 * F.tine.wideMm * F.tine.highMm);
  });
  it('has a flat foot that is wide, low and clear of the part', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, fin = finFor(post(), at, LAYERS, F)!, all = seen(fin, at);
    const foot = all.filter((v) => Math.abs(v[1]) > F.thickMm / 2 + 1e-6);
    expect(Math.max(...foot.map((v) => v[2]))).toBeCloseTo(F.base.highMm);
    expect(Math.max(...foot.map((v) => Math.abs(v[1])))).toBeCloseTo(F.base.wideMm / 2, 1);
    expect(Math.min(...foot.map((v) => v[0]))).toBeGreaterThanOrEqual(F.base.clearMm - 1e-9);
    // Longer at the plate than at its top, and far more foot than the post has.
    expect(fin.longMm).toBeCloseTo(F.topMm + F.spread * fin.highMm, 0);
    expect(fin.footMm2).toBeGreaterThan(3 * 36);
    expect(fin.mm3).toBeLessThan(0.25 * 6 * 6 * 60);
  });
  it('follows a face that leans outward, with tines that stay level', () => {
    const at = { x: 12, y: 0, out: [1, 0] as const }, part = leaning(20), fin = finFor(part, at, LAYERS, F)!, all = seen(fin, at);
    expect(fin.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6, 10, 14, 18, 22, 26, 30]);
    // Each meets the face where its top layer has it, half a layer below its top, and is no longer than the room.
    for (const t of fin.tines) { expect(t.at[0]).toBeCloseTo(12 + 0.5 * (t.at[2] - 0.1)); expect(t.spanMm).toBeCloseTo(F.gapMm); expect(t.from[0] - t.at[0]).toBeCloseTo(F.gapMm); }
    // Nothing of the fin itself goes into the face or comes nearer than half its room.
    for (const [along, across, up] of all) if (Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(along - 0.5 * up).toBeGreaterThan(F.gapMm / 2);
    // Every corner of a tine lies on a layer.
    for (const [along, across, up] of all) if (along - 0.5 * up < F.gapMm / 2 && Math.abs(across) <= F.tine.wideMm / 2 + 1e-9) expect(Math.abs(up / 0.2 - Math.round(up / 0.2))).toBeLessThan(1e-6);
  });
  it('never comes back toward a face that leans away, and leaves out a tine that would be too long', () => {
    const at = { x: 12, y: 0, out: [1, 0] as const }, fin = finFor(leaning(-20), at, LAYERS, F)!, all = seen(fin, at);
    // At 2 mm the face is 0.95 mm further back than at the plate; at 6 mm it is out of reach.
    expect(fin.tines).toHaveLength(1);
    expect(fin.tines[0]!.spanMm).toBeCloseTo(F.gapMm - 0.05 + 0.95);
    expect(fin.tines[0]!.spanMm).toBeLessThanOrEqual(F.tine.spanMm);
    expect(fin.highMm).toBeCloseTo(2 + F.overMm);
    for (const [along, across] of all) if (Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(along).toBeGreaterThan(F.gapMm - 0.06);
  });
  it('is the same fin when part and place are turned, and at a corner', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, part = post(), fin = finFor(part, at, LAYERS, F)!;
    const turned = { ...part, positions: part.positions.map((_, i) => (i % 3 === 0 ? -part.positions[i + 1]! : i % 3 === 1 ? part.positions[i - 1]! : part.positions[i]!)) };
    const other = finFor(turned, { x: -6, y: 3, out: [-1, 0] }, LAYERS, F)!;
    expect(other.mm3).toBeCloseTo(fin.mm3);
    expect(other.footMm2).toBeCloseTo(fin.footMm2);
    expect(other.tines.map((t) => [+t.at[0].toFixed(3), +t.at[1].toFixed(3), +t.at[2].toFixed(3)])).toEqual(fin.tines.map((t) => [+(-t.at[1]).toFixed(3), +t.at[0].toFixed(3), +t.at[2].toFixed(3)]));
    // At a corner, along the diagonal: the tines meet the corner itself.
    const corner = finFor(part, { x: 6, y: 6, out: [1, 1] }, LAYERS, F)!;
    expect(corner.tines).toHaveLength(12);
    for (const t of corner.tines) { expect(t.at[0]).toBeCloseTo(6, 1); expect(t.at[1]).toBeCloseTo(6, 1); expect(t.spanMm).toBeLessThan(F.gapMm + 0.5); }
  });
  it('takes other tines: one layer high, or ending at the face', () => {
    const at = { x: 3, y: 6, out: [0, 1] as const }, thin = finFor(post(), at, LAYERS, F, F.thinTine)!, touch = finFor(post(), at, LAYERS, F, F.touchTine)!;
    expect(thin.tines.every((t) => t.layers === 1)).toBe(true);
    expect(thin.touchMm2).toBeCloseTo(12 * F.thinTine.wideMm * F.thinTine.highMm);
    expect(Math.min(...seen(touch, at).map((v) => v[0]))).toBeCloseTo(-F.touchTine.intoMm);
    expect(F.touchTine.intoMm).toBeLessThan(F.tine.intoMm);
  });
  it('follows a face that leans away when it may, by no more than its rule', () => {
    const at = { x: 12, y: 0, out: [1, 0] as const }, part = leaning(-20), fin = finFor(part, at, LAYERS, { ...F, backPer: 1 })!, all = seen(fin, at);
    // The face goes back 0.5 mm for each mm: the edge may follow 1 mm, so every tine keeps the room, up to 0.8 of the height.
    expect(fin.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6, 10, 14, 18, 22, 26, 30]);
    for (const t of fin.tines) { expect(t.spanMm).toBeCloseTo(F.gapMm); expect(t.at[0]).toBeCloseTo(12 - 0.5 * (t.at[2] - 0.1)); }
    // Nothing of the fin itself is nearer to the face than its room, within half a layer's step.
    for (const [along, across, up] of all) if (Math.abs(across) > F.tine.wideMm / 2 + 1e-9) expect(along + 0.5 * up).toBeGreaterThan(F.gapMm - 0.06);
    // It still goes down to the plate where it has been furthest out.
    expect(Math.min(...all.filter((v) => v[0] >= F.gapMm - 0.06 && Math.abs(v[1]) > F.tine.wideMm / 2).map((v) => v[2]))).toBeCloseTo(0);
    // With a quarter of a mm for each mm the edge falls behind, and the tines get longer until one is too long.
    const slow = finFor(part, at, LAYERS, { ...F, backPer: 0.25 })!;
    expect(slow.tines.map((t) => +t.at[2].toFixed(3))).toEqual([2, 6]);
    expect(slow.tines[0]!.spanMm).toBeGreaterThan(F.gapMm + 0.3);
    expect(slow.tines[1]!.spanMm).toBeGreaterThan(slow.tines[0]!.spanMm);
    // Without the rule nothing changes.
    expect(finFor(part, at, LAYERS, { ...F, backPer: 0 })!.mesh.positions).toEqual(finFor(part, at, LAYERS, F)!.mesh.positions);
  });
  it('is not made where no tine finds the part', () => {
    expect(finFor(post(), { x: 30, y: 6, out: [0, 1] }, LAYERS, F)).toBeNull();
    expect(finFor(post(), { x: 3, y: 6, out: [0, 0] }, LAYERS, F)).toBeNull();
    expect(finFor({ positions: new Float64Array(0), indices: new Uint32Array(0) }, { x: 0, y: 0, out: [1, 0] }, LAYERS, F)).toBeNull();
    // A part lower than the first tine.
    expect(finFor(post(6, 1.5), { x: 3, y: 6, out: [0, 1] }, LAYERS, F)).toBeNull();
  });
});

describe('fins that hold a part which is tall on little', () => {
  it('stand across a thin bowl on its edge, on one side, and reach most of the way up', () => {
    const part = bowl(), hold = finsFor(part, null, LAYERS, H)!;
    // The long way of the bowl is x; the fins stand along y, on the same side.
    expect(Math.abs(hold.along[0])).toBeCloseTo(1);
    expect(hold.fins.length).toBeGreaterThanOrEqual(2);
    expect(hold.fins.length).toBeLessThanOrEqual(H.most);
    expect(new Set(hold.at.map((a) => Math.sign(a.out[1]))).size).toBe(1);
    for (const a of hold.at) expect(Math.abs(a.out[0])).toBeLessThan(1e-9);
    // Apart by more than their feet are wide.
    const xs = hold.at.map((a) => a.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(H.fin.base.wideMm * hold.grown + H.betweenMm - 1e-9);
    // Each is joined by many tines, the highest above two thirds of the 87 mm.
    for (const fin of hold.fins) { expect(fin.tines.length).toBeGreaterThanOrEqual(10); expect(fin.tines[fin.tines.length - 1]!.at[2]).toBeGreaterThan(58); for (const t of fin.tines) expect(t.spanMm).toBeLessThanOrEqual(H.fin.tine.spanMm + 1e-6); }
    // By the sums they hold it, with feet far larger than the 16 mm2 it stands on.
    expect(hold.holds).toBeGreaterThanOrEqual(1);
    expect(hold.footMm2).toBeGreaterThan(200);
    expect(hold.tines).toBe(hold.fins.reduce((n, f) => n + f.tines.length, 0));
  });
  it('take the side that is not seen, and the other one when asked', () => {
    const part = bowl(), hollow = finsFor(part, part.inside, LAYERS, H)!, bulge = finsFor(part, part.inside.map((v) => 1 - v), LAYERS, H)!, turned = finsFor(part, part.inside, LAYERS, H, -1)!;
    // The bowl opens toward -y.
    expect(hollow.at.every((a) => a.out[1] < 0)).toBe(true);
    expect(bulge.at.every((a) => a.out[1] > 0)).toBe(true);
    expect(turned.at.every((a) => a.out[1] > 0)).toBe(true);
    // On the hidden side no tine leaves a mark that is seen; on the other side, and where nothing is known, each does.
    expect([hollow.seen, bulge.seen, turned.seen, finsFor(part, null, LAYERS, H)!.seen]).toEqual([0, 0, turned.tines, finsFor(part, null, LAYERS, H)!.tines]);
    expect(turned.tines).toBeGreaterThan(5);
  });
  it('make their feet wider for a taller part, and say when they would not hold', () => {
    const low = finsFor(board(60, 3, 30), null, LAYERS, H)!, high = finsFor(board(60, 3, 110), null, LAYERS, H)!;
    expect(low.holds).toBeGreaterThanOrEqual(1);
    expect(high.holds).toBeGreaterThanOrEqual(1);
    expect(high.grown).toBeGreaterThanOrEqual(low.grown);
    expect(high.footMm2).toBeGreaterThan(low.footMm2);
    // With hardly any grip nothing holds: the best that was found is given, and says so.
    const weak = finsFor(board(60, 3, 110), null, LAYERS, { ...H, gripMPa: 0.0005 })!;
    expect(weak.holds).toBeLessThan(1);
    expect(weak.grown).toBe(H.grow[H.grow.length - 1]);
  });
  it('know a thin part on its edge from one that lies, and from a post', () => {
    expect(onEdge(bowl(), H)).toBe(true);
    expect(onEdge(board(40, 2, 60), H)).toBe(true);
    expect(onEdge(lying(bowl()), H)).toBe(false);
    expect(onEdge(post(), H)).toBe(false);
    // Thin, but no taller than it is thick.
    expect(onEdge(board(40, 2, 3), H)).toBe(false);
    expect(onEdge({ positions: new Float64Array(0), indices: new Uint32Array(0) }, H)).toBe(false);
  });
  it('come by themselves only for a thin part on its edge that they hold, also above a thin neck of it', () => {
    const alone = finsAlone(bowl(), null, LAYERS, H)!;
    expect(alone.fins).toHaveLength(2);
    expect(alone.holds).toBeGreaterThanOrEqual(1);
    // The tines reach to about 0.8 of its height: a neck below that is held, one above is not.
    expect(alone.toMm).toBeGreaterThan(58);
    expect(finsAlone(bowl(), null, LAYERS, H, 3)).not.toBeNull();
    expect(finsAlone(bowl(), null, LAYERS, H, 80)).toBeNull();
    expect(finsAlone(lying(bowl()), null, LAYERS, H)).toBeNull();
    // A block is neither.
    expect(finsAlone(post(30, 60), null, LAYERS, H)).toBeNull();
    // They would not hold it.
    expect(finsAlone(board(40, 2, 120), null, LAYERS, { ...H, gripMPa: H.gripMPa / 1000 })).toBeNull();
  });
  it('stand round a column: two at neighboring corners, three only where two do not do', () => {
    expect([isColumn(post(), H), isColumn(post(30, 60), H), isColumn(bowl(), H)]).toEqual([true, false, false]);
    const part = post(), hold = finsFor(part, null, LAYERS, H)!;
    expect(hold.fins).toHaveLength(2);
    expect(hold.holds).toBeGreaterThanOrEqual(1);
    // From its middle outward through two corners that are neighbors.
    const [a, b] = hold.at;
    for (const q of hold.at) { expect([q.x, q.y]).toEqual([3, 3]); expect(Math.abs(q.out[0])).toBeCloseTo(Math.SQRT1_2, 6); expect(Math.abs(q.out[1])).toBeCloseTo(Math.SQRT1_2, 6); }
    expect(a!.out[0] * b!.out[0] + a!.out[1] * b!.out[1]).toBeCloseTo(0, 6);
    expect(finsAlone(part, null, LAYERS, H)).toEqual(hold);
    // With feet that may not grow, two do not hold it.
    expect(finsFor(part, null, LAYERS, { ...H, grow: [1] })!.fins).toHaveLength(3);
    // Away from the skin that is seen later: the two faces at x = 0 and y = 0 are hidden. The opposite side by choice.
    const hidden = Uint8Array.from({ length: part.indices.length / 3 }, (_, f) => ([0, 1].some((k) => [0, 1, 2].every((i) => part.positions[3 * part.indices[3 * f + i]! + k] === 0)) ? 1 : 0)), away = finsFor(part, hidden, LAYERS, H)!, other = finsFor(part, hidden, LAYERS, H, -1)!;
    expect(away.seen).toBeLessThan(other.seen);
  });
  it('are not made where two have no room', () => {
    // No column, and too short for two on a side.
    expect(finsFor(post(7, 15), null, LAYERS, H)).toBeNull();
    expect(finsFor({ positions: new Float64Array(0), indices: new Uint32Array(0) }, null, LAYERS, H)).toBeNull();
  });
});

describe('fins in the print file', () => {
  const PLA = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = PLA.colours.slice(0, 2).map((c) => slotFor(PLA, c));
  const made = (own?: FigurePart['own'], layoutOnly = true, more: Partial<FigurePart> = {}) => { const { inside: _, ...mesh } = bowl(), r = buildFigureProject({ title: 'B', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments, parts: [{ name: 'Bowl', filament: 1, ...mesh, ...(own && { own }), ...more }], measured: true, layoutOnly }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
  const config = (own?: FigurePart['own'], more: Partial<FigurePart> = {}): string => strFromU8(unzipSync(made(own, false, more).bytes)['Metadata/model_settings.config']!);
  it('are made only where they were chosen, and then nothing speaks against the bowl on its edge', () => {
    const bare = made();
    expect(bare.holds![0]!.fine).toBe(false);
    expect(bare.risks![0]).not.toBeNull();
    const r = made({ fin_hold: '1' });
    expect(r.holds![0]!.fine).toBe(true);
    expect(r.holds![0]!.has.fins).toBe(true);
    expect(r.risks![0]).toBeNull();
    expect(bare.holds![0]!.has.fins).toBeUndefined();
    // And its tines are handed out, to be found again in the layers: as they were drawn, their height from the plate.
    const [t] = r.tines!, { inside, ...mesh } = bowl(), drawn = finsFor(mesh, null, { firstMm: 0.2, layerMm: t!.layerMm }, H)!.fins.flatMap((f) => f.tines);
    void inside;
    expect(t).toMatchObject({ holds: true, wideMm: H.fin.tine.wideMm });
    expect(t!.list.map((q) => q.at)).toEqual(drawn.map((q) => [q.at[0], q.at[1]]));
    expect(Math.min(...t!.list.map((q) => q.topMm))).toBeGreaterThan(0);
    expect(bare.tines).toBeUndefined();
    // Of the bowl without fins the builder says that they would help; not of one that has them, not of one that lies, not of a post.
    expect(bare.risks![0]!.finsHelp).toBe(true);
    expect(made(undefined, true, { positions: lying(bowl()).positions }).risks![0]?.finsHelp).toBeUndefined();
    const tall = made(undefined, true, post(6, 80)).risks![0]!;
    expect(tall).not.toBeNull();
    expect(tall.finsHelp).toBe(true);
    // A post gets them where they were asked for, and then nothing speaks against it.
    const held = made({ fin_hold: 'auto' }, true, post(6, 80));
    expect([held.risks![0], held.holds![0]!.has.fins]).toEqual([null, true]);
    expect(held.tines![0]!.holds).toBe(true);
  });
  it('come by themselves only where a thin part on its edge needs them', () => {
    const fins = (own: FigurePart['own'], more: Partial<FigurePart> = {}) => { const files = unzipSync(made(own, false, more).bytes); return Object.keys(files).filter((n) => n.startsWith('3D/Objects/')).map((n) => strFromU8(files[n]!)).join(); };
    // On its edge: the same fins as when they were chosen.
    expect(fins({ fin_hold: 'auto' })).toBe(fins({ fin_hold: '1' }));
    expect(made({ fin_hold: 'auto' }).holds![0]!.has.fins).toBe(true);
    // Laid down again, as after an Undo: none, and the file is the one without the choice.
    const flat = { positions: lying(bowl()).positions };
    expect(config({ fin_hold: 'auto' }, flat)).not.toContain('Bowl, fin');
    expect(fins({ fin_hold: 'auto' }, flat)).toBe(fins(undefined, flat));
    expect(config({ fin_hold: 'auto' }, flat)).not.toContain('fin_hold');
  });
  it('stand in the object of the part, in its filament, with no brim unless one was chosen', () => {
    const text = config({ fin_hold: '1' });
    expect(text).toContain('value="Bowl, fin 1"');
    expect(text).toContain('value="Bowl, fin 2"');
    expect(text).not.toContain('fin_hold');
    expect(text).toContain('key="brim_type" value="no_brim"');
    // One object: the fins are pieces of the bowl's object, so that the slicer joins them.
    expect(text.match(/<object /g)).toHaveLength(1);
    expect(config({ fin_hold: '1', brim_type: 'outer_only', brim_width: '4' })).toContain('key="brim_type" value="outer_only"');
    expect(config()).not.toContain('Bowl, fin');
    expect(config({ fin_hold: '0' })).not.toContain('Bowl, fin');
  });
  it('have the walls of their object drawn one line wide, so that every tine is two lines; nothing is said of a part without fins', () => {
    // Where the line width follows the shape, a tine is one line, and on two bowls made by hand it nearly ended in the gap.
    expect(config({ fin_hold: '1' })).toContain('key="wall_generator" value="classic"');
    expect(config({ fin_hold: 'auto' })).toContain('key="wall_generator" value="classic"');
    expect(config()).not.toContain('wall_generator');
    expect(config({ fin_hold: '0' })).not.toContain('wall_generator');
  });
  it('take the other side when that is chosen', () => {
    const fins = (own: FigurePart['own']) => { const files = unzipSync(made(own, false).bytes); return Object.keys(files).filter((n) => n.startsWith('3D/Objects/')).map((n) => strFromU8(files[n]!)).join(); };
    expect(fins({ fin_hold: '2' })).not.toBe(fins({ fin_hold: '1' }));
    expect(config({ fin_hold: '2' })).toContain('value="Bowl, fin 1"');
  });
});

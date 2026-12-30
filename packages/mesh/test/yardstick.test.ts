import { keptScores, scoreDelta } from './yardstick/kept';
import { views } from './yardstick/views';
import { expect, it } from 'vitest';
import { figure, figures, type Figure } from './yardstick/figures';
import { TriTree } from '../src/tree';
import { connectors, exposed, grooveLine, mainRim, measure, rim, seam, topology } from './yardstick/measures';
import type { Vec3 } from '../src/types';

// Stacked blocks. One extra ring belongs to the lower block. Giving it to
// the upper block transfers exactly 40 x 0.5 square mm of exterior.
function blocks(chip = false) {
  const xy = [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10], [5, 10], [0, 10], [0, 5]];
  const positions = Float32Array.from([-10, -0.5, 0, 10].flatMap(z => xy.map(([x, y]) => [x!, y!, z]).concat([[5, 5, z]]).flat()));
  const faces: number[] = [], labels: number[] = [];
  const sides = [0, 1].map(() => ({ indices: [] as number[], source: [] as number[] }));
  const add = (a: number, b: number, c: number, label: number, side: number) => {
    const into = sides[side]!;
    into.indices.push(a, b, c);
    into.source.push(label < 0 ? -1 : labels.length);
    if (label >= 0) {
      faces.push(a, b, c);
      labels.push(label);
    }
  };
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    for (let k = 0; k < 3; k++) {
      const a = i + 9 * k, b = j + 9 * k, label = Number(k === 2), side = Number(k >= (chip ? 1 : 2));
      add(a, b, b + 9, label, side);
      add(a, b + 9, a + 9, label, side);
    }
    add(j, i, 8, 0, 0);
    add(i + 27, j + 27, 35, 1, 1);
    const s = chip ? 9 : 18;
    add(s + i, s + j, s + 8, -1, 0);
    add(s + j, s + i, s + 8, -1, 1);
  }
  const input: Figure = {
    positions, indices: Uint32Array.from(faces), truth: Uint8Array.from(labels),
    rgb: Uint8Array.from(labels.flatMap(v => v ? [0, 0, 0] : [255, 255, 255]))
  };
  const part = (i: number) => ({ positions: positions.slice(), indices: Uint32Array.from(sides[i]!.indices), source: Int32Array.from(sides[i]!.source) });
  const top = part(1), bottom = part(0);
  return { input, top, bottom, score: (way: Vec3 = [0, 0, 1]) => measure(input, top, bottom, true, way) };
}

it('measures a matching pair, a single tooth and an open triangular hole', () => {
  const { top, score } = blocks();
  const perfect = score();
  expect(perfect).toMatchObject({ closed: true, shells: 1, openMm: 0, neighbour: 0, wrong: 0, blocked: 0, support: 0 });
  expect(perfect.withinPct).toBeCloseTo(100);
  for (const x of [perfect.mean, perfect.worst, perfect.tooth, perfect.zigzag, perfect.skinMm, perfect.gapMm, perfect.rimMm, perfect.behindMm]) expect(x).toBeCloseTo(0, 8);
  top.positions[3 * 19 + 2] = -0.5;
  const tooth = score();
  expect(tooth.worst).toBeCloseTo(0.5);
  expect(tooth.tooth).toBeCloseTo(0.5);
  expect(tooth.zigzag).toBeCloseTo(1);
  expect(tooth.withinPct).toBeCloseTo(85, 0);
  expect(tooth.mean).toBeCloseTo(0.0625, 2);
  top.indices = top.indices.slice(3);
  expect(topology(top).closed).toBe(false);
  expect(topology(top).openMm).toBeCloseTo(Math.hypot(5, 0.5) + 10.5 + Math.hypot(5, 10));
});

it('counts a transferred strip even when the paint is corrected', () => {
  const { input, top, bottom, score } = blocks(true);
  expect(score()).toMatchObject({ neighbour: 20, wrong: 20, worst: 0.5, withinPct: 0, tooth: 0 });
  const shown = top.source.map(s => s < 0 ? s : input.truth.indexOf(1));
  expect(measure(input, { ...top, shown }, bottom, true, [0, 0, 1])).toMatchObject({ neighbour: 20, wrong: 0 });
});

it('detects clearance, blocked travel, displaced skin, overhang in the original orientation', () => {
  const { bottom, top, score } = blocks();
  expect(score([0, 0, -1]).blocked).toBeGreaterThanOrEqual(100);
  for (let i = 2; i < bottom.positions.length; i += 3) bottom.positions[i] = bottom.positions[i]! - 0.4;
  expect(score().gapMm).toBeCloseTo(0.4);
  expect(score().rimMm).toBeCloseTo(0.4);
  expect(score().behindMm).toBeCloseTo(0.4);
  top.positions[3 * 35 + 2] = 11.5;
  expect(score().skinMm).toBeCloseTo(0.5);
  top.positions[3 * 26 + 2] = 1;
  expect(score().support).toBeCloseTo(100 * Math.hypot(1, 0.2));
});

it.each(figures)('%s stays closed and keeps the same labels through damage', kind => {
  const clean = figure(kind, false), rough = figure(kind, true);
  const intended = rim(rough, t => !!rough.truth[t]);
  expect(seam(grooveLine(rough), intended).worst).toBeGreaterThan(0.2);
  expect(seam(grooveLine(clean), rim(clean, t => !!clean.truth[t])).worst).toBeCloseTo(0, 7);
  expect(clean.indices.length / 3).toBe(60120);
  expect(clean.truth.every((v, t) => v === rough.truth[t])).toBe(true);
  expect(clean.rgb.some((v, i) => v !== rough.rgb[i])).toBe(true);
  for (const m of [clean, rough]) {
    const heights = m.positions.filter((_, i) => i % 3 === 2);
    expect([Math.min(...heights), Math.max(...heights)]).toEqual([0, 100]);
    expect(topology(m)).toEqual({ closed: true, shells: 1, openMm: 0 });
  }
});

it('keeps a detached closed shell distinct from a hole', () => {
  const { top } = blocks();
  const copy = top.positions.map((x, i) => i % 3 === 0 ? x + 30 : x);
  expect(topology({
    positions: Float32Array.of(...top.positions, ...copy),
    indices: Uint32Array.of(...top.indices, ...top.indices.map(i => i + top.positions.length / 3))
  }))
    .toEqual({ closed: true, shells: 2, openMm: 0 });
});

it('renders six labelled PNGs without writing files', () => {
  const { input, top } = blocks();
  const html = views('block', input, top, true);
  expect(html.match(/data:image\/png;base64,iVBOR/g)).toHaveLength(6);
  for (const side of ['front', 'back', 'left', 'right', 'top', 'bottom']) expect(html).toContain('>' + side + '<');
});

it('measures the shaft even when a nominal ten mm square has shrunk or is absent', () => {
  const { top, bottom } = blocks();
  const peg = { at: [5, -5] as [number, number], deg: 0, widthMm: 10, from: 0, to: 10, deepMm: 10, rootMm: 3 };
  const way: Vec3 = [0, 0, 1];
  expect(connectors([peg], bottom, way).pegs).toBe(0);
  expect(connectors([peg], top, way)).toEqual({ pegs: 1, width: 10, thin: false });
  const positions = top.positions.map((x, i) => i % 3 === 0 ? 5 + (x - 5) / 20 : x);
  expect(connectors([peg], { ...top, positions }, way)).toEqual({ pegs: 1, width: 0.5, thin: true });
});

it('keeps a short exposed edge and excludes a joint hidden only by the assembled mate', () => {
  const { top, bottom } = blocks();
  const line = new TriTree(Float32Array.of(0, 2, 0, 0, 2.01, 0, 4, 5, 0, 6, 5, 0), Uint32Array.of(0, 1, 1, 2, 3, 3));
  const a = new TriTree(top.positions, top.indices), b = new TriTree(bottom.positions, bottom.indices);
  expect(exposed(line, a).idx).toEqual(line.idx);
  expect(exposed(line, a, b).idx).toEqual(Uint32Array.of(0, 1, 1));
  expect(() => exposed(new TriTree(line.pos, line.idx.slice(3)), a, b)).toThrow('No visible seam');
});

it('separates a tiny closed fleck from a larger ring without dropping short arcs', () => {
  const pos = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 0, 0, 9, 0.1, 0, 9, 0, 0.1);
  const ring = [0, 1, 1, 1, 2, 2, 2, 0, 0], fleck = ring.map(v => v + 3);
  const raw = new TriTree(pos, Uint32Array.from([...ring, ...fleck]));
  const main = mainRim(raw);
  expect(main.specks).toBe(1);
  expect(main.longestSpeckMm).toBeCloseTo(0.2 + Math.SQRT2 / 10);
  expect(main.line.idx).toEqual(Uint32Array.from(ring));
  expect(seam(raw, main.line).worst).toBeGreaterThan(7);
  expect(mainRim(new TriTree(pos, Uint32Array.from(fleck.slice(3)))).specks).toBe(0);
});

it('scores a cut on the displaced groove even when ownership stays nominal', () => {
  const { input, score } = blocks(true);
  input.groove = Float64Array.from(input.positions.filter((_, i) => i % 3 === 2), z => z + 0.5);
  const result = score();
  expect(result.mean).toBeCloseTo(0, 8);
  expect(result.worst).toBeCloseTo(0, 8);
  expect(result.withinPct).toBeCloseTo(100);
  expect(result.neighbour).toBe(20);
});

it('ignores CPU time and refuses comparisons with the old seam scores', () => {
  const row = { label: 'braid-clean', part: 'rest', mean: 1, cpu: 20, specks: 2 };
  expect(scoreDelta(row, { ...row, mean: 2, cpu: 10 })).toEqual({
    label: row.label, part: row.part, mean: -1, specks: 0
  });
  expect(scoreDelta(row, { ...row, grooveMean: 2 })).toHaveProperty('status', 'incompatible yardstick');
  expect(scoreDelta(row, { mean: 2 })).toHaveProperty('status', 'incompatible yardstick');
});

it('has comparable kept scores for both parts of each finish, without timing', () => {
  for (const kind of figures) for (const finish of ['clean', 'rough']) for (const part of ['pick', 'rest']) {
    const matches = keptScores.filter(row => row.label === kind + '-' + finish && row.part === part);
    expect(matches).toHaveLength(1);
    const row = matches[0]!;
    expect(row).not.toHaveProperty('cpu');
    expect(scoreDelta(row, row)).toMatchObject({ mean: 0, worst: 0, specks: 0, longestSpeckMm: 0 });
  }
});

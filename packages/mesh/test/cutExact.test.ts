import { deepStrictEqual } from 'node:assert';
import { cpuUsage, env } from 'node:process';
import { expect, it } from 'vitest';
import { pick, pickBodies } from '../src/bodies';
import { closedParts, sealed, stitch, survivingFaces } from '../src/cleanSplit';
import { attachSpecks, cachedMeasure, concat, type Local } from '../src/cut';
import { remapSelection } from '../src/inlay';
import { volume } from '../src/topology';
import type { TriMesh } from '../src/types';
import { box, ring } from './shapes';

// Set CUT_CPU=1 for a single larger comparison of each isolated operation.
const large = env.CUT_CPU === '1';
const local = (m: TriMesh, offset = 0): Local => ({
  ...m, source: Int32Array.from({ length: m.indices.length / 3 }, (_, i) => i + offset),
});
const big = local(large ? ring(20, 5, 500, 300) : box(25, 25, 25));
const small = Array.from({ length: 100 }, (_, i) => local(large
  ? ring(20, 1 + (37 * i % 11) / 10, 50, 30, i * 60)
  : box(2, 2, 2, i * 4), i * 3000));
const specks = Array.from({ length: 98 }, (_, i) => local(box(.01, .01, .01, 25 + i / 64), i * 12));

function compare<T>(id: number, old: () => T, current: () => T) {
  // Windows CPU counters can report zero for a short call. Batch until several ticks pass.
  const run = (fn: () => T) => {
    const start = cpuUsage();
    let value: T, calls = 0, us: number;
    do {
      value = fn();
      calls++;
      const { user, system } = cpuUsage(start);
      us = user + system;
    } while (large && us < 62500 && calls < 10000);
    return { value, calls, ms: us / (1000 * calls) };
  };
  const a = run(old), b = run(current);
  if (large) console.log(id, a.ms, b.ms, a.calls, b.calls);
  // Node compares typed arrays byte for byte, including signed zero in positions.
  deepStrictEqual(b.value, a.value);
}

it('2 appends interleaved specks in insertion order for each destination', () => {
  specks[0]!.positions[1] = -0;
  const append = (batch: boolean) => {
    const targets = [{ mesh: big }, { mesh: small[0]! }];
    const pairs = new Map(specks.map((mesh, i) => [{ mesh }, targets[i % 10 ? 0 : 1]!] as const));
    if (batch) attachSpecks(pairs);
    else for (const [l, to] of pairs) to.mesh = concat([to.mesh, l.mesh]);
    return targets;
  };
  compare(2, () => append(false), () => append(true));
});

it('3 preserves old per-body picks including interleaved shells and a single body', () => {
  const single = small[0]!, one = new Int32Array(single.source.length);
  deepStrictEqual(pickBodies(single, one, [[0]]), [pick(single, one, [0])]);
  const model = concat(small), shell = model.source.map((_, t) => Math.floor(t / small[0]!.source.length));
  const bodies = small.map((_, i) => [i]);
  const old = (groups: number[][]) => groups.map((wanted) => pick(model, shell, wanted));
  compare(3, () => old(bodies), () => pickBodies(model, shell, bodies));
  for (const groups of [[[0]], [[2, 0], [1]], []]) {
    deepStrictEqual(pickBodies(model, shell, groups), old(groups));
  }
});

function bounds(m: TriMesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i++) {
    const k = i % 3;
    lo[k] = Math.min(lo[k]!, m.positions[i]!);
    hi[k] = Math.max(hi[k]!, m.positions[i]!);
  }
  return [lo, hi] as const;
}

it('4 compares every near and distant speck against the original box', () => {
  const decisions = (measure: typeof bounds) => specks.map((m) => {
    const [al, ah] = measure(m), [bl, bh] = measure(big);
    return [0, 1, 2].every((k) => al[k]! <= bh[k]! + 1 && bl[k]! <= ah[k]! + 1);
  });
  compare(4, () => decisions(bounds), () => decisions(cachedMeasure(bounds)));
});

it('5 preserves strict rejection, open input fallback and repaired outputs', () => {
  const open = local({ positions: big.positions.slice(0, 9), indices: Uint32Array.of(0, 1, 2) });
  const good = local(box(2, 2, 2)), repair = concat([good, local({ positions: good.positions, indices: Uint32Array.of(0, 0, 1) })]);
  const old = (from: Local, parts: { mesh: Local }[]) => {
    const strict = sealed(from), made = parts.map((p) => {
      if (sealed(p.mesh)) return p;
      const mesh = stitch(p.mesh, false);
      return sealed(mesh) ? { ...p, mesh } : null;
    });
    return strict && made.includes(null) ? null : made.map((p, i) => p ?? parts[i]!);
  };
  const parts = [{ mesh: good }];
  compare(5, () => old(big, parts), () => closedParts(big, parts));
  for (const from of [good, open]) for (const mesh of [good, open, repair]) {
    const both = [...parts, { mesh }];
    deepStrictEqual(closedParts(from, both), old(from, both));
  }
});

it('8 compacts surviving triangles in order, retaining negative source ids', () => {
  const x = Array.from(big.indices), from = Array.from(big.source, (s) => s % 7 ? s : -1);
  const alive = from.map((_, t) => t % 1000 !== 0);
  const old = (): Local => {
    const keep = from.flatMap((_, t) => alive[t] ? [t] : []);
    return { positions: big.positions, indices: Uint32Array.from(keep.flatMap((t) => x.slice(3 * t, 3 * t + 3))), source: Int32Array.from(keep, (t) => from[t]!) };
  };
  compare(8, old, () => survivingFaces(big.positions, x, from, alive));
  alive.fill(false);
  deepStrictEqual(survivingFaces(big.positions, x, from, alive), old());
});

it('9 keeps stable volume ties and recomputes after concatenation', () => {
  const sorted = (size: typeof volume) => small.slice().sort((a, b) => size(b) - size(a))
    .map((mesh) => [small.indexOf(mesh), size(mesh)]);
  compare(9, () => sorted(volume), () => sorted(cachedMeasure(volume)));
  const size = cachedMeasure(volume);
  size(small[0]!);
  const merged = concat([small[0]!, specks[0]!]);
  expect(size(merged)).toBe(volume(merged));
});

it('10 remaps repeated, missing and empty selections byte for byte', () => {
  const source = big.source.map((s) => s % 5 ? s % 4 : -1);
  const old = (chosen: Uint8Array) => Uint8Array.from(source, (s) => chosen[s]!);
  const chosen = Uint8Array.of(255, 1, 0, 2);
  compare(10, () => old(chosen), () => remapSelection(source, chosen));
  deepStrictEqual(remapSelection(source, new Uint8Array()), old(new Uint8Array()));
});

import { describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { areaSkin, areasWith, grooveAreas, tintAreas, triangleArea, wholeAreas } from '../src';
import { GROOVED_AREAS, groovedFigure } from './groovedFigure';

const { sizes } = splitterDefaults.grooveColours, { mesh, truth } = groovedFigure(), n = truth.length;
const found = grooveAreas(mesh, null, sizes), skin = Array.from({ length: n }, (_, t) => triangleArea(mesh.positions, mesh.indices, t));
/** For each real area the share of its skin in one area of its own, counted less for what else is in that one. */
const alike = (of: Int32Array): number[] => GROOVED_AREAS.map((_, a) => {
  const by = new Map<number, number>();
  let own = 0;
  truth.forEach((v, t) => { if (v === a) { own += skin[t]!; by.set(of[t]!, (by.get(of[t]!) ?? 0) + skin[t]!); } });
  const all = areaSkin(mesh, of);
  return Math.max(...[...by].map(([i, mm2]) => mm2 / (own + all.get(i)! - mm2)));
});
const edges = (of: Int32Array): number => of.reduce((s, a, t) => { for (let k = 0; k < 3; k++) { const o = found.near[3 * t + k]!; if (o > t && of[o] !== a) s++; } return s; }, 0);

describe('the areas of a plain figure between its grooves', () => {
  it('finds eyes, mouth, belly and arms, each as an area of its own, and hardly anything else', () => {
    const count = found.usual + 1, each = alike(areasWith(mesh, found, count, sizes));
    each.forEach((v, a) => expect(v, GROOVED_AREAS[a]).toBeGreaterThan(0.9));
    expect(count).toBeLessThanOrEqual(GROOVED_AREAS.length + 2);
  }, 60_000);
  it('gives as many areas as asked for, and fewer never break one up', () => {
    const more = areasWith(mesh, found, 5, sizes), fewer = areasWith(mesh, found, 3, sizes), into = new Map<number, number>();
    expect(new Set(more).size).toBe(5);
    expect(new Set(fewer).size).toBe(3);
    more.forEach((a, t) => { expect(into.get(a) ?? fewer[t]).toBe(fewer[t]); into.set(a, fewer[t]!); });
  });
  it('keeps the largest areas when there are only a few', () => {
    const each = alike(areasWith(mesh, found, 4, sizes));
    for (const a of ['belly', 'left arm', 'right arm'] as const) expect(each[GROOVED_AREAS.indexOf(a)], a).toBeGreaterThan(0.9);
  });
  it('makes borders shorter without losing an area', () => {
    const plain = areasWith(mesh, found, 7, sizes), even = areasWith(mesh, found, 7, sizes, 3);
    expect(new Set(even).size).toBe(7);
    expect(edges(even)).toBeLessThanOrEqual(edges(plain));
  });
  it('gives half a mouth its other half from the body, and takes none of the body for it', () => {
    const at = GROOVED_AREAS.indexOf('mouth'), whole = areasWith(mesh, found, found.usual + 1, sizes), most = (a: string): number => { const by = new Map<number, number>(); truth.forEach((v, t) => { if (GROOVED_AREAS[v] === a) by.set(whole[t]!, (by.get(whole[t]!) ?? 0) + skin[t]!); }); return [...by].sort((i, j) => j[1] - i[1])[0]![0]; };
    const mouth = most('mouth'), body = most('body'), middle = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]!]!, 0);
    const half = whole.map((a, t) => (a === mouth && middle(t) < 0 ? body : a));
    expect(alike(half)[at]).toBeLessThan(0.6);
    wholeAreas(mesh, found.near, found.groove, half, sizes, found.mm);
    alike(half).forEach((v, a) => expect(v, GROOVED_AREAS[a]).toBeGreaterThan(0.9));
  });
  it('leaves the faces of a cut alone', () => {
    const source = Int32Array.from({ length: n }, (_, t) => (t % 50 ? t : -1)), of = grooveAreas(mesh, source, sizes).of;
    expect(of.every((a, t) => (a === -1) === (source[t] === -1))).toBe(true);
  }, 60_000);
  it('never gives neighbors one color while there is another', () => {
    const of = areasWith(mesh, found, 7, sizes), tints = tintAreas(of, found.near, 3);
    for (let i = 0; i < 3 * n; i++) { const o = found.near[i]!, a = of[Math.floor(i / 3)]!; if (o >= 0 && of[o] !== a) expect(tints.get(of[o]!)).not.toBe(tints.get(a)); }
    expect(new Set(tintAreas(of, found.near, 9).values()).size).toBe(7);
  });
});

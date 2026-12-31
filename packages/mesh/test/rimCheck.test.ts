import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { rimOf, type TriMesh } from '../src/index';

type Kind = 'own' | 'other' | 'cut';
const sizes = splitterDefaults.byHand.rim, MM = 0.25, MANY = 40;
/** A flat sheet of 10 x 10 mm in squares of 0.25 mm, each skin of the part, skin of the other side or cut face. `chosen`: whether the part is the one that was chosen. */
function sheet(kind: (x: number, y: number) => Kind, chosen: boolean, seen?: (y: number) => boolean) {
  const positions: number[] = [], indices: number[] = [], source: number[] = [], on: number[] = [], shows: number[] = [], at = (i: number, j: number): number => j * (MANY + 1) + i;
  for (let j = 0; j <= MANY; j++) for (let i = 0; i <= MANY; i++) positions.push(i * MM, j * MM, 0);
  for (let j = 0; j < MANY; j++) for (let i = 0; i < MANY; i++) {
    const k = kind((i + 0.5) * MM, (j + 0.5) * MM);
    for (const corners of [[at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]]) {
      source.push(k === 'cut' ? -1 : source.length);
      on.push(Number((k === 'own') === chosen));
      shows.push(Number(seen?.((j + 0.5) * MM)));
      indices.push(...corners);
    }
  }
  const mesh: TriMesh = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
  return rimOf({ source: Int32Array.from(source, (_, t) => t) }, Uint8Array.from(on), { chosen, mesh: { ...mesh, source: Int32Array.from(source) } }, sizes, seen && Uint8Array.from(shows));
}
const clean = { lips: 0, lipsMm: 0, lipsMm2: 0, holes: 0, scraps: 0 }, half = (x: number): Kind => (x < 5 ? 'own' : 'cut');

describe.each([true, false])('what a cut left at its seam, on the part that was chosen: %s', (chosen) => {
  it('a straight seam has nothing', () => expect(sheet(half, chosen)).toEqual(clean));
  it('a lip of the other side that stands off the rim is found, with how far it reaches and its size', () => {
    const rim = sheet((x, y) => (x > 5 && x < 8 && y > 4 && y < 4.5 ? 'other' : half(x)), chosen);
    expect(rim).toMatchObject({ lips: 1, holes: 0, scraps: 0 });
    expect(rim.lipsMm).toBeCloseTo(3, 4);
    expect(rim.lipsMm2).toBeCloseTo(1.5, 4);
  });
  it('a seam that lies a little beside its line is no lip, however long', () => expect(sheet((x) => (x > 5 && x < 5.25 ? 'other' : half(x)), chosen)).toEqual(clean));
  it('skin of the other side that no cut face touches is no lip of this cut', () => expect(sheet((x, y) => (x > 1 && x < 3 && y > 1 && y < 3 ? 'other' : half(x)), chosen)).toEqual(clean));
  it('counts a small hole in the skin and a small scrap beside the seam, and leaves a place where the parts really touch', () => {
    expect(sheet((x, y) => (x > 4 && x < 4.5 && y > 4 && y < 4.5 ? 'cut' : half(x)), chosen)).toEqual({ ...clean, holes: 1 });
    expect(sheet((x, y) => (x > 5.5 && x < 6 && y > 4 && y < 4.5 ? 'own' : half(x)), chosen)).toEqual({ ...clean, scraps: 1 });
    expect(sheet((x, y) => (x > 1 && x < 3 && y > 1 && y < 3 ? 'cut' : half(x)), chosen)).toEqual(clean);
  });
  it('counts only what shows, when it is told what does', () => {
    const both = (x: number, y: number): Kind => (x > 5 && x < 8 && y > 4 && y < 4.5 ? 'other' : x > 5.5 && x < 6 && y > 6 && y < 6.5 ? 'own' : x > 4 && x < 4.5 && y > 7 && y < 7.5 ? 'cut' : half(x));
    expect(sheet(both, chosen, () => true)).toMatchObject({ lips: 1, holes: 1, scraps: 1 });
    expect(sheet(both, chosen, (y) => y < 3)).toEqual(clean);
  });
  it('a part without a cut face has nothing', () => expect(sheet(() => 'own', chosen)).toEqual(clean));
});

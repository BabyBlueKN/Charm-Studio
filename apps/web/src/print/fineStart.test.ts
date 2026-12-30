import { describe, expect, it } from 'vitest';
import { fineMm, fineStart } from './fineStart';

/** A shape turned about its middle, radius and height from below. */
function turned(rings: readonly (readonly [number, number])[], n = 48) {
  const positions: number[] = [], indices: number[] = [];
  for (const [r, z] of rings) for (let k = 0; k < n; k++) positions.push(r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z);
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n); indices.push(a, b, b + n, a, b + n, a + n); }
  return { positions, indices };
}
const lean = (deg: number, wide: number): number => wide * Math.tan((deg * Math.PI) / 180);
describe('where fine layers begin', () => {
  it('is a little below what they help, and in the middle where they help nothing', () => {
    // A leg 60 mm high, then a chin that leans out at 30 degrees from flat: 0.2 mm layers do not carry it, 0.08 mm ones do.
    const chin = (deg: number, z = 60) => turned([[5, z - 60], [5, z], [15, z + lean(deg, 10)], [15, z + 40]]);
    expect(fineStart(chin(30), 0.2, 0.08, 0.4)).toBe(58);
    // From the bottom of the part, whatever height it is given at.
    expect(fineStart(chin(30, 160), 0.2, 0.08, 0.4)).toBe(58);
    // Too flat for both, and steep enough for both.
    expect([fineStart(chin(10), 0.2, 0.08, 0.4), fineStart(chin(60), 0.2, 0.08, 0.4)]).toEqual([50, 50]);
    // With 0.12 mm all that is steeper than 30 degrees holds already.
    expect([fineStart(chin(25), 0.12, 0.08, 0.4), fineStart(chin(35), 0.12, 0.08, 0.4)]).toEqual([58, 50]);
  });
  it('leaves out what is hidden, and what is far below the head', () => {
    const p = turned([[5, 0], [5, 60], [15, 60 + lean(30, 10)], [15, 100]]);
    expect(fineStart({ ...p, hidden: new Uint8Array(p.indices.length / 3).fill(1) }, 0.2, 0.08, 0.4)).toBe(50);
    expect(fineStart(turned([[5, 0], [5, 20], [15, 20 + lean(30, 10)], [15, 100]]), 0.2, 0.08, 0.4)).toBe(50);
  });
  it('knows the thin layers of a nozzle', () => expect([fineMm(0.4, 0.08), fineMm(0.2, 0.04), fineMm(0.6, 0.18)]).toEqual([0.08, 0.04, 0.18]));
});

/**
 * A test piece for the places where support of our own holds a part (W-65): plain blocks, four with a slope of 45° and three with a flat underside, that differ only in how they
 * are held there. NOTHING HERE HAS BEEN PRINTED: it is a design to find out with.
 */
import type { Manifold } from 'manifold-3d';
import { connect } from './topology';

import { withSolids, type Engine } from './engine';
import type { PropSizes } from './props';
import type { TriMesh, Vec3 } from './types';

/** `grown`: as today, small necks that are one with the part. `touch`: the same necks end at its face, in an object of their own. `press`: as `touch`, but `pressMm` further on. `gap`: no necks, only the empty layer below. */
export type Contact = 'grown' | 'touch' | 'press' | 'gap';
export interface ContactBlock { letter: string; slope: boolean; contact: Contact; part: TriMesh; /** Not with `grown`, where both are one. */ support: TriMesh | null; /** Where the necks end. */ at: Vec3[]; /** Where only the empty layer is, below a flat underside. */ open: Vec3[] }
export interface ContactSizes { /** How far the edge of the support stays off a slope, mm: as the strip of the brace. */ offMm: number; /** The same for the last slope: a shorter way across. */ nearMm: number; pressMm: number; wallMm: number; crestMm: number; }
const WIDE = 16, HIGH = 26, THICK = 3, SLOPES = ['grown', 'touch', 'press'] as const, FLATS = ['grown', 'touch', 'gap'] as const;
/** Strokes of the letters on a grid of 2 by 4: from x, y to x, y. */
const LETTERS: Record<string, [number, number, number, number][]> = {
  A: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 4, 2, 4], [0, 2, 2, 2]], B: [[0, 0, 0, 4], [0, 4, 1.5, 4], [1.5, 2, 1.5, 4], [0, 2, 2, 2], [2, 0, 2, 2], [0, 0, 2, 0]], C: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 0, 2, 0]],
  G: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 0, 2, 0], [2, 0, 2, 2], [1, 2, 2, 2]],
  D: [[0, 0, 0, 4], [0, 4, 1.5, 4], [1.5, 4, 2, 3.5], [2, 0.5, 2, 3.5], [1.5, 0, 2, 0.5], [0, 0, 1.5, 0]], E: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 2, 1.6, 2], [0, 0, 2, 0]], F: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 2, 1.6, 2]],
};

export function contactPiece(engine: Engine, props: Pick<PropSizes, 'neckMm' | 'rootMm' | 'intoMm' | 'layerMm' | 'gapLayers' | 'padMm'>, sizes: ContactSizes): ContactBlock[] {
  const M = engine.Manifold;
  return withSolids((own) => {
    const box = (x: number, y: number, z: number, X: number, Y: number, Z: number): Manifold => own(own(M.cube([X - x, Y - y, Z - z])).translate([x, y, z])), all = (list: Manifold[]): Manifold => own(M.union(list));
    /** From the side, y and z, and from x to X. */
    const side = (outline: [number, number][], x: number, X: number): Manifold => own(own(M.extrude([outline], X - x)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, 0, 0, 1]));
    const letter = (c: string): Manifold[] => LETTERS[c]!.map(([x, y, X, Y]) => { const s = 1.5, at = (a: number, b: number): Manifold => own(own(M.cylinder(0.8, 0.45, 0.45, 12)).translate([WIDE / 2 - s + s * a, -11 + s * b, 1])); return own(M.hull([at(x, y), at(X, Y)])); });
    const meshOf = (m: Manifold): TriMesh => { const g = m.getMesh(); return connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); };
    const { neckMm: n, rootMm, intoMm, layerMm, padMm } = props, t = Math.SQRT2 * THICK, columns = [WIDE / 4, (3 * WIDE) / 4];
    const build = (slope: boolean, contact: Contact, c: string, offMm = sizes.offMm): ContactBlock => {
      const open: Vec3[] = slope ? [] : columns.flatMap((x) => [12, 20].map((y): Vec3 => [x, y, 10])), pad = [box(0, -13, 0, WIDE, 1, 1.2), ...letter(c)], at: Vec3[] = [], necks: Manifold[] = [], body: Manifold[] = [], into = contact === 'grown' ? intoMm : contact === 'press' ? sizes.pressMm : 0;
      let part: Manifold;
      if (slope) {
        // The underside runs from y = 1, z = 0 up at 45°.
        part = all([...pad, side([[1 - t, 0], [1, 0], [1 + HIGH, HIGH], [1 + HIGH - t, HIGH]], 0, WIDE)]);
        const off = Math.SQRT2 * offMm, top = HIGH - 4;
        for (const x of columns) {
          body.push(side([[1 + off, 0], [1 + HIGH + 2, 0], [1 + HIGH + 2, 2], [1 + top + off, top]], x - 1.5, x + 1.5));
          for (const z of [6, 11, 16, 21]) {
            // Straight across, three layers high, thinnest at the face, as those of the brace.
            const tall = Math.max(n, 3 * layerMm), slab = (y: number, wide: number, z0: number, z1: number): Vec3[] => [-wide / 2, wide / 2].flatMap((a) => [z0, z1].map((h): Vec3 => [x + a, y, h]));
            const face = (h: number): number => 1 + h;
            necks.push(own(M.hull([...slab(face(z) + off + 0.6, rootMm, z - tall - off, z), ...slab(face(z - tall), n, z - tall, z - tall), ...slab(face(z), n, z, z)])));
            if (into) necks.push(own(M.hull([...slab(face(z - tall) - into, n, z - tall, z - tall), ...slab(face(z) - into, n, z, z), ...slab(face(z - tall) + 0.02, n, z - tall, z - tall), ...slab(face(z) + 0.02, n, z, z)])));
            at.push([x, face(z - tall / 2), z - tall / 2]);
          }
        }
        body.push(box(0, 4, 0, WIDE, 1 + HIGH + 2, padMm));
      } else {
        const low = 10, gap = props.gapLayers * layerMm, from = 6, to = 26;
        part = all([...pad, box(0, 0, 0, WIDE, 4, low + THICK), box(0, 0, low, WIDE, to, low + THICK)]);
        for (const x of columns) {
          body.push(box(x - sizes.wallMm / 2, from, 0, x + sizes.wallMm / 2, to, low - 1), box(x - sizes.crestMm / 2, from, low - 1.2, x + sizes.crestMm / 2, to, low - gap), box(x - 3, from, 0, x + 3, to, padMm));
          if (contact !== 'gap') for (const y of [8, 16, 24]) {
            const flat = (wide: number, z: number): Vec3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Vec3 => [x + (a! * wide) / 2, y + (b! * wide) / 2, z]);
            necks.push(own(M.hull([...flat(rootMm, low - 1.3), ...flat(rootMm, low - 1), ...flat(n, low + (into || 0)), ...(into ? flat(n, low - 0.1) : [])])));
            at.push([x, y, low]);
          }
        }
        for (const y of [from, to - 2]) body.push(box(0, y, 0, WIDE, y + 2, padMm));
      }
      const support = all([...body, ...necks]);
      if (contact === 'grown') return { letter: c, slope, contact, part: meshOf(all([part, support])), support: null, at, open };
      // Nothing of it lies inside the part, but for what is pressed on purpose.
      return { letter: c, slope, contact, part: meshOf(part), support: meshOf(contact === 'press' ? support : own(support.subtract(part))), at, open };
    };
    return [...SLOPES.map((c, i) => build(true, c, 'ABC'[i]!)), ...FLATS.map((c, i) => build(false, c, 'DEF'[i]!)), build(true, 'touch', 'G', sizes.nearMm)];
  });
}

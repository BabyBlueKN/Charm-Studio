/**
 * The loose piece of a ball joint (CX-46): a ball on a short neck that goes on as a peg. It is printed lying, so that its layers run along
 * the neck and not across it, and the peg is glued into a hole in the part that turns. The ball has a slit, and its two halves are the
 * springs: they close a little when it is pushed into its socket and press against it from then on, which is what holds a pose. So the
 * socket is a plain round hollow with a slightly narrower mouth and nothing in it that bends or breaks, and a joint that got loose gets
 * a new piece with a wider ball (`tights`). Nothing here has been printed.
 */
import type { Manifold } from 'manifold-3d';
import type { Own } from './cut';
import { withSolids, type Engine } from './engine';
import type { TriMesh, Vec3 } from './types';

export interface KeySizes {
  /** How far the mouth of the socket reaches in over the ball on each side: this share of the ball, and at least so much. */
  gripShare: number;
  leastGripMm: number;
  /** How much wider than its socket the ball is on each side before it goes in, loosest first. */
  tightsMm: readonly number[];
  slitMm: number;
  /** How far the slit goes on into the neck, times the radius of the ball: the least and the most. As short as the plastic allows. */
  slitInto: readonly [number, number];
  /** The most the halves may stretch while the ball goes in, and the stiffness of the plastic, N/mm2. */
  mostStrain: number;
  stiffNmm2: number;
  /** The flat sides it lies on: this share of half the thickness of its neck, so that the neck lies on the plate as well as the ball. */
  flat: number;
  /** The peg, times the radius of the ball, and at least so long; the room round it, round the neck where the halves still move, and at its end. */
  peg: number;
  leastPegMm: number;
  gapMm: number;
  looseMm: number;
  endMm: number;
}
/** One piece. `neckMm`, `flatMm`: half its width and half its thickness. `slitTo`: where the slit ends, and `longTo` the peg, from the middle of the ball. */
export interface BallKey { r: number; tightMm: number; neckMm: number; flatMm: number; slitMm: number; slitTo: number; longTo: number }
/** How its halves bend. `springNmm`: the force on one of them for each mm. */
export interface KeySpring { slitTo: number; strain: number; springNmm: number; gripDeg: number; undercutMm: number }

const SIDES = 72, STEPS = 120, STRIPS = 40;
const RAD = Math.PI / 180;

/**
 * One half of the ball with its half of the neck as a beam that is held where the slit ends and pressed at the widest place of the ball.
 * For a beam whose section changes along its length: y = F / E * sum of a a / I, and the strain at a section is F a c / (E I), with a the
 * distance from the force, I the second moment of the section and c its furthest fibre from its middle line (as `ballLip` has it for lips).
 */
function bend(r: number, neck: number, flat: number, slitMm: number, slitTo: number, stiff: number): { strain: number; springNmm: number } {
  let give = 0, most = 0;
  for (let i = 0; i < STEPS; i++) {
    const z = (slitTo * (i + 0.5)) / STEPS, ball = r * r - z * z, half = Math.max(neck, ball > 0 ? Math.sqrt(ball) : 0), from = slitMm / 2, wide = (half - from) / STRIPS;
    let area = 0, sum = 0, square = 0;
    for (let k = 0; k < STRIPS; k++) { const x = from + (k + 0.5) * wide, a = 2 * wide * Math.min(flat, Math.sqrt(Math.max(0, half * half - x * x))); area += a; sum += a * x; square += a * x * x; }
    const middle = sum / area, second = square - area * middle * middle + (area * wide * wide) / 12, edge = Math.max(half - middle, middle - from);
    give += (z * z * slitTo) / STEPS / second;
    most = Math.max(most, (z * edge) / second);
  }
  return { strain: most / give, springNmm: stiff / give };
}
/** The slit of a ball, as short as it can be with the tightest of the pieces still going in, and the mouth of its socket. `strain`: of that one. */
export function keySpring(ballMm: number, neckMm: number, sizes: KeySizes): KeySpring {
  const r = ballMm / 2, wide = r + Math.max(...sizes.tightsMm), undercutMm = Math.max(sizes.leastGripMm, sizes.gripShare * ballMm), most = undercutMm + wide - r, begins = Math.sqrt(Math.max(0, wide * wide - neckMm * neckMm)), [least, far] = sizes.slitInto;
  let out = { slitTo: 0, strain: Infinity, springNmm: 0 };
  for (let into = least; into <= far + 1e-9 && out.strain > sizes.mostStrain; into += 0.05) {
    // The tightest piece is also the widest, so it bends the most of all. How hard it presses is taken from the ball as named, which is a little less.
    const slitTo = begins + into * r, of = (radius: number) => bend(radius, neckMm, sizes.flat * neckMm, sizes.slitMm, slitTo, sizes.stiffNmm2);
    out = { slitTo, strain: of(wide).strain * most, springNmm: of(r).springNmm };
  }
  return { ...out, undercutMm, gripDeg: Math.acos(1 - undercutMm / r) / RAD };
}
/**
 * What it holds, about, worked out and not measured, N mm. Both halves rub on the socket by their edges, `flatMm` from the line across the slit:
 * about that line, its weakest way, that is the arm they have. Every other way they have more.
 */
export const keyHold = ({ tightMm, flatMm }: Pick<BallKey, 'tightMm' | 'flatMm'>, springNmm: number, friction: number): number => 2 * friction * springNmm * tightMm * flatMm;
/** How far the peg goes, where the part that has it begins at `from`. */
export const keyLong = (r: number, slitTo: number, from: number, sizes: KeySizes): number => Math.max(slitTo + 0.5, from) + Math.max(sizes.leastPegMm, sizes.peg * r);

/** Round, with two flat sides. */
const rod = (engine: Engine, own: Own, radius: number, flat: number, from: number, to: number): Manifold => own(own(own(engine.Manifold.cylinder(to - from, radius, radius, SIDES)).translate([0, 0, from])).intersect(own(own(engine.Manifold.cube([4 * radius, 2 * flat, to - from + 2], true)).translate([0, 0, (from + to) / 2]))));
/** The piece, with the middle of its ball at 0, its peg up and its flat sides to the front and the back. */
export function keySolid(engine: Engine, own: Own, { r, tightMm, neckMm, flatMm, slitMm, slitTo, longTo }: BallKey): Manifold {
  const M = engine.Manifold, wide = r + tightMm, ball = own(own(M.sphere(wide, SIDES)).intersect(own(M.cube([4 * wide, 2 * flatMm, 4 * wide], true))));
  // The end of the peg is slanted, so that it finds its hole.
  const lead = 0.4, peg = own(rod(engine, own, neckMm, flatMm, 0, longTo).intersect(own(own(M.cylinder(longTo, neckMm + longTo, neckMm - lead, SIDES)).translate([0, 0, 0]))));
  return own(own(ball.add(peg)).subtract(own(own(M.cube([slitMm, 4 * wide, slitTo + 2 * wide], true)).translate([0, 0, slitTo / 2 - wide]))));
}
/** The hole for its peg, wider round the neck, where the halves still move, and round what of the widest ball comes out of the socket. */
export function keyHole(engine: Engine, own: Own, { r, neckMm, flatMm, slitTo, longTo }: BallKey, sizes: KeySizes): Manifold {
  const M = engine.Manifold, peg = rod(engine, own, neckMm + sizes.gapMm, flatMm + sizes.gapMm, 0, longTo + sizes.endMm), neck = rod(engine, own, neckMm + sizes.looseMm, flatMm + sizes.looseMm, 0, slitTo + 0.5);
  const wide = r + Math.max(...sizes.tightsMm) + sizes.looseMm, ball = own(own(M.sphere(wide, SIDES)).intersect(own(M.cube([4 * wide, 2 * (flatMm + sizes.looseMm), 4 * wide], true))));
  return own(own(peg.add(neck)).add(ball));
}
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return { positions: Float32Array.from(m.vertProperties), indices: Uint32Array.from(m.triVerts) }; };
/** The piece where it sits: `at` the middle of its ball, `way` along its peg, `side` across its slit. */
export function keyMesh(engine: Engine, key: BallKey, at: Vec3, way: Vec3, side: Vec3): TriMesh {
  const [a, b] = [way, side], third: Vec3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return withSolids((own) => meshOf(own(keySolid(engine, own, key).transform([...side, 0, ...third, 0, ...way, 0, ...at, 1]))));
}
/** The room it takes on the plate, lying on a flat side, its peg along x. */
export const keyBox = ({ r, tightMm, longTo }: BallKey): { long: number; across: number } => ({ long: r + tightMm + longTo, across: 2 * (r + tightMm) });
/** Lying ready to print, its corner at (x, y). */
export const keyLying = (engine: Engine, key: BallKey, x: number, y: number): TriMesh => keyMesh(engine, key, [x + key.r + key.tightMm, y + key.r + key.tightMm, key.flatMm], [1, 0, 0], [0, 1, 0]);

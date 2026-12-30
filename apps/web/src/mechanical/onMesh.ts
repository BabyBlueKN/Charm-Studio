/** Holes for hardware in an opened model: from the holes of a part to its triangles, in one place for the worker and the tests (docs/design/MECHANICAL.md). */
import { bakeHoles, holeAsk, holeFrame, holeProfile, holeThread, mouthMm, nutShape, threadMouth, threadRing, type HardwareHole, type Holed, type Ink, type MeshHole, type Plain } from '@charm-studio/document';
import { cutHoles, type Engine, type HoleTool, type WallAsk } from '@charm-studio/mesh';

/** Points round a thread, and layers to a turn. */
const THREAD_STEPS = 36;
export const holeTool = (h: HardwareHole, mirrored = false): HoleTool => ({ point: h.point, ...holeFrame(h), mouthMm: mouthMm(h), profile: (up, reach) => holeProfile(h, up, reach), nut: (up, slot) => nutShape(h, up, slot), thread: h.type === 'threaded' ? { ring: threadRing(holeThread(h)!, THREAD_STEPS), pitchMm: h.pitchMm!, topMm: threadMouth(h)!.stepDeep, deepMm: h.depthMm, left: mirrored } : null });

export interface HoledPart { /** Null when it cannot be made. */ holed: Holed | null; problem: string | null }
export const NOT_CLOSED = 'This model has open places, so no hole can be cut into it yet. Use Prepare in the 3D Splitter to close it first.';

/** `mirrored`: the model is seen as in a mirror, so threads are cut the other way round. */
export function holePart(engine: Engine, plain: Plain, list: readonly MeshHole[], body: Ink, mirrored = false): HoledPart {
  const cut = cutHoles(engine, plain, list.map((h) => holeTool(h, mirrored)));
  if (!('problem' in cut)) return { holed: bakeHoles(plain, cut, list, body, mirrored), problem: null };
  return { holed: null, problem: cut.problem === 'open' ? NOT_CLOSED : cut.problem === 'beside' ? 'There is no plastic here: this hole is beside the part, or there is one here already. Move it.' : 'The hole could not be cut at this place. Move it a little.' };
}

/** What to measure round a hole of an opened model. `cut`: the mesh has it already. */
export const wallAsk = (h: HardwareHole, cut: boolean): WallAsk => ({ ...holeAsk(h), cut });

/** The hole where its own line goes into the model nearest to its point: a place that was typed lies on the skin then. The same hole when the line meets nothing. */
export function ontoSurface<H extends HardwareHole>({ positions: p, indices: x }: Pick<Plain, 'positions' | 'indices'>, h: H): H {
  const [ox, oy, oz] = h.point, [wx, wy, wz] = h.normal;
  let best: number | null = null;
  for (let i = 0; i < x.length; i += 3) {
    const a = 3 * x[i]!, b = 3 * x[i + 1]!, c = 3 * x[i + 2]!, ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!, ux = p[b]! - ax, uy = p[b + 1]! - ay, uz = p[b + 2]! - az, vx = p[c]! - ax, vy = p[c + 1]! - ay, vz = p[c + 2]! - az;
    const hx = wy * vz - wz * vy, hy = wz * vx - wx * vz, hz = wx * vy - wy * vx, det = ux * hx + uy * hy + uz * hz;
    // Only faces that look the way the hole opens; for those it is below 0.
    if (det > -1e-14) continue;
    const sx = ox - ax, sy = oy - ay, sz = oz - az, s = (sx * hx + sy * hy + sz * hz) / det;
    if (s < -1e-9 || s > 1 + 1e-9) continue;
    const gx = sy * uz - sz * uy, gy = sz * ux - sx * uz, gz = sx * uy - sy * ux, t = (wx * gx + wy * gy + wz * gz) / det;
    if (t < -1e-9 || s + t > 1 + 1e-9) continue;
    const far = (vx * gx + vy * gy + vz * gz) / det;
    if (best === null || Math.abs(far) < Math.abs(best)) best = far;
  }
  return best === null || Math.abs(best) < 1e-5 ? h : { ...h, point: [ox + best * wx, oy + best * wy, oz + best * wz] };
}

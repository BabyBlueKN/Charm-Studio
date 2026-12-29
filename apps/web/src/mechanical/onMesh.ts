/** Holes for hardware in an opened model: from the holes of a part to its triangles, in one place for the worker and the tests (docs/design/MECHANICAL.md). */
import { bakeHoles, holeFrame, holeProfile, holeThread, mouthMm, nutShape, seatDeep, threadMouth, threadRing, wallWanted, type HardwareHole, type Holed, type Ink, type MeshHole, type Plain } from '@charm-studio/document';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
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
  return { holed: null, problem: cut.problem === 'open' ? NOT_CLOSED : cut.problem === 'beside' ? 'This hole is beside the part. Move it onto the part.' : 'The hole could not be cut at this place. Move it a little.' };
}

/** What to measure round a hole. `cut`: the mesh has it already. */
export function wallAsk(h: HardwareHole, cut: boolean): WallAsk {
  const { x, y, n } = holeFrame(h), mouth = threadMouth(h), r = mouth?.step ?? h.holeMm / 2, t = h.topMm / 2, deep = h.depthMm ?? 0, rings: WallAsk['rings'] = [];
  // A flat head is widest at the face only; half way down says enough of its slope.
  const seat = seatDeep(h), head = h.type === 'nut' ? 0 : seat, sunk = h.type === 'countersunk';
  if (h.type === 'countersunk') rings.push({ r: (t + r) / 2, from: head * 0.49, to: head * 0.51 });
  if (h.type === 'counterbored' || h.type === 'bearing') rings.push({ r: t, from: h.leadMm, to: head });
  // A nut from the side is open on that side, and it is held between plastic over and under it; beside it only the screw counts.
  if (h.type === 'nut' && h.nutFrom === 'face') rings.push({ r: mouthMm(h), from: 0, to: h.topDeepMm });
  const from = Math.max(head, h.leadMm, mouth?.stepDeep ?? 0, h.type === 'nut' ? seat : 0);
  rings.push({ r, from, to: h.depthMm === null ? from + Math.max(2, 2 * h.holeMm) : Math.max(deep, from) });
  return { point: h.point, x, y, n, rings, depthMm: h.depthMm, endMm: r, outMm: h.type === 'nut' ? h.topMm / 2 / Math.cos(h.nut === 'hex' ? Math.PI / 6 : Math.PI / 4) : mouthMm(h), seat: seat ? { deepMm: seat, r: sunk ? r + 0.05 : (r + t) / 2, openMm: (sunk ? seat : h.topDeepMm) / 2 } : null, wantMm: wallWanted(h), floorMm: D.print.floorMm, cut };
}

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

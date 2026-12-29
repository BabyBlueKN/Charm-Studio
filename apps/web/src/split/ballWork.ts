/**
 * Ball joints among the connectors (CX-46): the sockets and holes are made before the pegs of the other joints, and the loose ball piece goes
 * with the loose pegs from then on. Apart from pegs.worker.ts, which runs it, so that it is tested without a worker. NOTHING HERE HAS BEEN PRINTED.
 */
import { ballDefaults, ballKeyDefaults } from '@charm-studio/defaults';
import { connectWithBall, partsMeet, type BallAsk, type BallJoint, type BallOptions, type Engine, type PegJoint, type TriMesh, type Vec3 } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
/** What came of a ball joint. `ring`: how far the part `moves` reaches when it is tipped; missing where it hardly tips. */
export interface BallMade extends Pick<BallJoint, 'parts' | 'made' | 'text' | 'why' | 'ballMm' | 'largest' | 'moves' | 'printing' | 'takes' | 'keep'> { ring?: TriMesh }

const add = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const POINTS = 64, ROUND = 8, THICK_MM = 0.5, BEYOND_MM = 2, LEAST_DEG = 3;
/** A ring past the end of the part that turns: as far as the line through its middle tips, every way round. */
export function ringOf({ at, way, turns, moves, ball }: Pick<BallJoint, 'at' | 'way' | 'turns' | 'moves' | 'ball'>, limb: TriMesh): TriMesh | undefined {
  if (moves === null || !turns.length || Math.min(...turns.map((t) => t.deg)) < LEAST_DEG) return undefined;
  const out: Vec3 = moves === ball ? way : [-way[0], -way[1], -way[2]], p = limb.positions;
  let far = 0;
  for (let i = 0; i < p.length; i += 3) far = Math.max(far, (p[i]! - at[0]) * out[0] + (p[i + 1]! - at[1]) * out[1] + (p[i + 2]! - at[2]) * out[2]);
  const reach = far + BEYOND_MM, line = Array.from({ length: POINTS }, (_, i): Vec3 => {
    const f = (i / POINTS) * turns.length, k = Math.floor(f), t = f - k, a = turns[k]!, b = turns[(k + 1) % turns.length]!;
    const to = unit(add([(1 - t) * a.way[0], (1 - t) * a.way[1], (1 - t) * a.way[2]], b.way, t)), deg = (((1 - t) * a.deg + t * b.deg) * Math.PI) / 180;
    return add(add(at, out, reach * Math.cos(deg)), to, reach * Math.sin(deg));
  });
  const positions: number[] = [], indices: number[] = [];
  line.forEach((q, i) => {
    const along = unit(add(line[(i + 1) % POINTS]!, line[(i + POINTS - 1) % POINTS]!, -1)), u = unit(add(q, at, -1)), v = cross(along, u), j = (i + 1) % POINTS;
    for (let k = 0; k < ROUND; k++) {
      const c = (2 * Math.PI * k) / ROUND, m = (k + 1) % ROUND;
      positions.push(...add(add(q, u, THICK_MM * Math.cos(c)), v, THICK_MM * Math.sin(c)));
      indices.push(i * ROUND + k, i * ROUND + m, j * ROUND + m, i * ROUND + k, j * ROUND + m, j * ROUND + k);
    }
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** The ball joints that are asked for, the lower part number first. `joints`: those to stand in the list of pegs, each with its loose piece where it was made. */
export function ballJoints(engine: Engine, parts: readonly Mesh[], asks: (a: number, b: number) => BallAsk | undefined, kept?: BallOptions['kept']): { parts: Mesh[]; balls: BallMade[]; joints: PegJoint[] } {
  const made = connectWithBall(engine, parts, ballKeyDefaults.sizes, asks, { filament: () => ballDefaults.filaments.PLA, ...(kept?.length && { kept }) });
  // Chosen for a part that was cut in two since: the half that the other part does not touch has nothing to do with it.
  const list = made.joints.filter((j) => j.why !== 'apart' || partsMeet(engine, parts[j.parts[0]]!, parts[j.parts[1]]!));
  return {
    parts: made.parts,
    balls: list.map((j) => { const ring = j.made ? ringOf(j, parts[j.moves!]!) : undefined; return { parts: j.parts, made: j.made, text: j.text, why: j.why, ballMm: j.ballMm, moves: j.moves, printing: j.printing, takes: j.takes, ...(j.keep && { keep: j.keep }), ...(j.largest !== undefined && { largest: j.largest }), ...(ring && { ring }) }; }),
    joints: list.map((j) => ({
      parts: j.parts, centre: j.at, areaMm2: 0, why: j.made ? null : 'no-room',
      pegs: j.key ? [{ at: j.at, way: j.way, side: j.side!, widthMm: 2 * (j.key.r + j.key.tightMm), lengthMm: j.key.r + j.key.tightMm + j.key.longTo, ball: j.key }] : [],
    })),
  };
}

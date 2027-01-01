/** The work of `joinModel.ts` that is done away from the page, apart from its worker, so that it can be tested without one. */
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { splitterDefaults } from '@charm-studio/defaults';
import { joinShapes, makeRoomIn, TriTree, type Engine, type JoinWay, type RoomIn, type TriMesh } from '@charm-studio/mesh';
import { checkSizes } from '../split/checkSizes';
import { paintOf, type JoinColour, type Painted } from './joinPaint';

type Skin = { positions: Float32Array; indices: Uint32Array };
/** One part as the page has it: an opened model still packed as text. `at`: into the frame of the model, null for the model itself. */
export interface JoinPart { name: string; hole: boolean; at: number[] | null; skin: Skin | Pick<MeshNode, 'positions' | 'indices'>; painted: Painted }
export interface JoinDone extends Pick<MeshNode, 'positions' | 'indices'> { paint?: NonNullable<MeshNode['paint']>; colour?: JoinColour }

function moved({ positions, indices }: Skin, m: readonly number[]): Skin {
  const at = new Float32Array(positions.length), c = (k: number): number => m[k]!, turned = c(0) * (c(5) * c(10) - c(9) * c(6)) - c(4) * (c(1) * c(10) - c(9) * c(2)) + c(8) * (c(1) * c(6) - c(5) * c(2)) < 0;
  for (let i = 0; i < at.length; i += 3) for (let k = 0; k < 3; k++) at[i + k] = c(k) * positions[i]! + c(4 + k) * positions[i + 1]! + c(8 + k) * positions[i + 2]! + c(12 + k);
  // A mirrored frame turns every triangle over.
  return { positions: at, indices: turned ? indices.map((_, i) => indices[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]!) : indices };
}
const skinOf = ({ at, skin }: JoinPart): Skin => { const own = typeof skin.positions === 'string' ? triangles(skin as Pick<MeshNode, 'positions' | 'indices'>) : (skin as Skin); return at ? moved(own, at) : own; };
/** `first`: the filament of a part that names none. What the user can put right is said in words (`why`), anything else is a fault. */
export function joinWork(engine: Engine, parts: readonly JoinPart[], way: JoinWay, first: string | null): JoinDone | { why: string } {
  try {
    const made = joinShapes(engine, parts.map((p) => ({ ...skinOf(p), name: p.name, ...(p.hole && { hole: p.hole }) })), way), colours = paintOf(made, parts.map((p) => p.painted), first);
    return 'why' in colours ? colours : { positions: packed(made.positions), indices: packed(made.indices), ...colours };
  } catch (e) {
    if (e instanceof Error && e.name === 'MeshError') return { why: e.message };
    throw e;
  }
}
/** A part with room for another one (`makeRoomIn`), and how the other one comes out, in the frame of the first. */
export interface RoomDone extends JoinDone, Pick<RoomIn, 'way' | 'gap' | 'why' | 'thin'> {}
/** Only the first of the two changes. The walls of the room get the color that is nearest on it: nothing of the other part's color goes into it. */
export function roomWork(engine: Engine, [part, goesIn]: readonly [JoinPart, JoinPart], first: string | null): RoomDone | { why: string; refused: true } {
  const fail = (why: string) => ({ why, refused: true as const });
  try {
    const was = skinOf(part) as TriMesh, { mesh, way, gap, why, thin } = makeRoomIn(engine, { ...was, name: part.name }, { ...(skinOf(goesIn) as TriMesh), name: goesIn.name }, { room: splitterDefaults.jointRoom, check: checkSizes(), ...splitterDefaults.makeRoom });
    const tree = new TriTree(was.positions, was.indices), { positions: p, indices: x } = mesh, middle = (t: number): [number, number, number] => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as [number, number, number];
    const colours = paintOf({ shape: new Uint32Array(mesh.source.length), triangle: Uint32Array.from(mesh.source, (s, t) => (s < 0 ? tree.nearestTriangle(...middle(t)) : s)) }, [part.painted], first);
    return 'why' in colours ? fail(colours.why) : { positions: packed(p), indices: packed(x), ...colours, way, gap, why, thin };
  } catch (e) {
    if (e instanceof Error && e.name === 'MeshError') return fail(e.message);
    throw e;
  }
}

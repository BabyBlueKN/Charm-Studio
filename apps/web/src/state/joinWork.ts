/** The work of `joinModel.ts` that is done away from the page, apart from its worker, so that it can be tested without one. */
import { packed, triangles, type MeshNode } from '@charm-studio/document';
import { joinShapes, type Engine, type JoinWay } from '@charm-studio/mesh';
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
/** `first`: the filament of a part that names none. What the user can put right is said in words (`why`), anything else is a fault. */
export function joinWork(engine: Engine, parts: readonly JoinPart[], way: JoinWay, first: string | null): JoinDone | { why: string } {
  try {
    const made = joinShapes(engine, parts.map(({ name, hole, at, skin }) => {
      const own = typeof skin.positions === 'string' ? triangles(skin as Pick<MeshNode, 'positions' | 'indices'>) : (skin as Skin);
      return { ...(at ? moved(own, at) : own), name, ...(hole && { hole }) };
    }), way), colours = paintOf(made, parts.map((p) => p.painted), first);
    return 'why' in colours ? colours : { positions: packed(made.positions), indices: packed(made.indices), ...colours };
  } catch (e) {
    if (e instanceof Error && e.name === 'MeshError') return { why: e.message };
    throw e;
  }
}

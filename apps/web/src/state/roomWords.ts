/** What is said of room that was made for one part in another (`makeRoom`). Pure, so it is tested without a page. */
import type { Vec3 } from '@charm-studio/mesh';
import type { JoinPart, RoomDone } from './joinWork';

/** `caught`: the part cannot be put in any more. `tight`: it goes in, but the two touch over a good part. */
export interface RoomSaid { text: string; caught: boolean; tight: boolean }

const WAYS: readonly (readonly [string, string])[] = [['to the left', 'to the right'], ['to the front', 'to the back'], ['downward', 'upward']];
/** Which way that is, as one stands before the plate. */
export function wayWords(way: Vec3): string {
  const k = [0, 1, 2].reduce((most, i) => (Math.abs(way[i]!) > Math.abs(way[most]!) ? i : most), 0);
  return WAYS[k]![way[k]! < 0 ? 0 : 1];
}
const mm = (v: number): string => `${+v.toFixed(2)} mm`;
/** `world`: where the part that got the room stands, as 16 numbers, column by column. */
export function roomWords({ way, gap, why, thin }: Pick<RoomDone, 'way' | 'gap' | 'why' | 'thin'>, { part, goesIn }: { part: string; goesIn: string }, world: ArrayLike<number>): RoomSaid {
  if (!way) return { caught: true, tight: false, text: `“${goesIn}” can no longer be put into “${part}”: the opening is narrower than what has to go through. Undo and move it further out, or cut “${part}” in two there.` };
  const out = [0, 1, 2].map((k) => world[k]! * way[0] + world[4 + k]! * way[1] + world[8 + k]! * way[2]) as Vec3, comes = `It comes out ${wayWords(out)}.`;
  if (!gap) return { caught: false, tight: true, text: `“${part}” is cut out for “${goesIn}”, but they touch all over: ${why === 'thin' ? 'the wall is too thin for a gap' : 'there was no safe place for a gap'}. It may be tight. ${comes}` };
  return { caught: false, tight: thin, text: `“${part}” has room for “${goesIn}”: ${gap.rimMm ? `${mm(gap.rimMm)} at the edge, ` : 'none at the edge, '}${gap.roomMm > gap.rimMm ? `up to ${mm(gap.roomMm)} ` : ''}where it is hidden. ${thin ? 'But they still touch where the wall is thin, so it may be tight. ' : ''}${comes}` };
}
export const onePiece = (parts: readonly JoinPart[]): [JoinPart, JoinPart] => [parts[0]!, parts[1]!];

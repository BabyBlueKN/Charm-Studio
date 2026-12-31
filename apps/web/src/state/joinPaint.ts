/** The colours of a model that was joined with other parts (`joinModel.ts`). */
import type { MeshNode, SceneNode } from '@charm-studio/document';
import type { Joined } from '@charm-studio/mesh';

export type JoinColour = NonNullable<MeshNode['paint']>['colours'][number];
/** What is known of a part's colour. */
export type Painted = Pick<SceneNode, 'color' | 'filamentId'> & Pick<Partial<MeshNode>, 'paint'>;
/** As many as a painted part can have (`paint` in packages/document). */
const MOST = 16;
/**
 * The colour of each new triangle, each with its filament. `colour`: all are one, and it is not the model's own, which has no paint; nothing: it
 * is. `why`: there are more than a part can have. None is given another colour or filament without a word.
 */
export function paintOf(made: Pick<Joined, 'shape' | 'triangle'>, nodes: readonly Painted[], first: string | null): { paint?: NonNullable<MeshNode['paint']>; colour?: JoinColour } | { why: string } {
  const own = nodes.map((n) => n.paint ?? null), plain = nodes.map((n): JoinColour => ({ hex: n.color, filamentId: n.filamentId ?? first })), of = (i: number, t: number): JoinColour => (own[i] ? own[i].colours[parseInt(own[i].of[t]!, 16)]! : plain[i]!);
  const colours: JoinColour[] = [], known = new Map<string, number>(), digits: string[] = [];
  made.shape.forEach((i, t) => {
    const c = of(i, made.triangle[t]!), key = `${c.hex} ${c.filamentId}`;
    let at = known.get(key);
    if (at === undefined) known.set(key, at = colours.push({ ...c }) - 1);
    // Chosen by hand on one of them, it is a choice for both.
    else if (c.near === undefined) delete colours[at]!.near;
    digits.push(at.toString(16));
  });
  if (colours.length > MOST) return { why: `Joined, this would have ${colours.length} colors, and one part can have ${MOST} at most. Give some of them the same color and filament first.` };
  if (own[0] || colours.length > 1 || colours[0]?.near !== undefined) return { paint: { of: digits.join(''), colours } };
  const [one] = colours, was = plain[0]!;
  return one && (one.hex !== was.hex || one.filamentId !== was.filamentId) ? { colour: one } : {};
}

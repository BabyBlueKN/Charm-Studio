/** The colours of a model that was joined with other parts (`joinModel.ts`). */
import type { MeshNode, SceneNode } from '@charm-studio/document';
import type { Joined } from '@charm-studio/mesh';

type Colour = NonNullable<MeshNode['paint']>['colours'][number];
/** The colour of each new triangle. Colours beyond the sixteen a part can have become the nearest one of them. Undefined when all are one, on a model that had no colours. */
export function paintOf(made: Pick<Joined, 'shape' | 'triangle'>, nodes: readonly SceneNode[], first: string | null): MeshNode['paint'] {
  const own = nodes.map((n) => (n.kind === 'mesh' && n.paint ? n.paint : null)), of = (i: number, t: number): Colour => (own[i] ? own[i].colours[parseInt(own[i].of[t]!, 16)]! : { hex: nodes[i]!.color, filamentId: nodes[i]!.filamentId ?? first });
  const colours: Colour[] = [], known = new Map<string, number>(), rgb = (hex: string): number[] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  const digits = Array.from(made.shape, (i, t) => {
    const c = of(i, made.triangle[t]!), key = `${c.hex} ${c.filamentId}`;
    let at = known.get(key);
    if (at === undefined) {
      if (colours.length < 16) at = colours.push({ hex: c.hex, filamentId: c.filamentId }) - 1;
      else {
        const want = rgb(c.hex), far = colours.map((o) => rgb(o.hex).reduce((n, v, k) => n + (v - want[k]!) ** 2, 0));
        at = far.indexOf(Math.min(...far));
      }
      known.set(key, at);
    }
    return at.toString(16);
  });
  return colours.length < 2 && !own[0] ? undefined : { of: digits.join(''), colours };
}

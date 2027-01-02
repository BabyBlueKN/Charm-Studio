/** What a part of the 3D Editor has of its own, and what becomes of it when the part is replaced by what the 3D Splitter made of it. */
import type { MeshNode, Project, SceneNode } from '@charm-studio/document';
import { paintedColours, type Sent } from './sameShape';

/**
 * Every field a mesh part has, each with what was decided about it. A field that is not here does not compile, `ownSettings.test.ts` names
 * it, and until then a part that has it is not replaced.
 * - `made`: comes with the new triangles, or says where the part belongs in the design.
 * - `compared`: looked at where it is compared (`changeOf`, `placesOf`, and the names in `sharedModel.ts`).
 * - `colours`: each colour keeps the filament it was given.
 * - `taken`: the new part takes it over as it is.
 * - `stays`: belongs to just these triangles, so a part that has it is never replaced.
 */
export const FIELDS: Record<keyof MeshNode, 'made' | 'compared' | 'colours' | 'taken' | 'stays'> = {
  id: 'made', kind: 'made', parentId: 'made', positions: 'made', indices: 'made', solid: 'made', hadPicture: 'made',
  name: 'compared', transform: 'compared', role: 'compared',
  color: 'colours', filamentId: 'colours', paint: 'colours',
  visible: 'taken', locked: 'taken', support: 'taken', brim: 'taken', seam: 'taken', ironing: 'taken',
  // Extra shaping is not in the triangles that go along; the model without its letters or its screw holes belongs to just this shape; print settings of an opened file hold for its heights, places and painted triangles.
  features: 'stays', filePrint: 'stays', texts: 'stays', holes: 'stays',
};
const TAKEN = (Object.keys(FIELDS) as (keyof MeshNode)[]).filter((k) => FIELDS[k] === 'taken');
/** Supports that were never set are off. */
const valueOf = (n: SceneNode, k: keyof MeshNode): unknown => (n as MeshNode)[k] ?? (k === 'support' ? 'off' : null);
const takenOf = (n: SceneNode): string => JSON.stringify(TAKEN.map((k) => valueOf(n, k)));
const isPlain = (n: SceneNode): boolean => TAKEN.every((k) => k === 'visible' || k === 'locked' || valueOf(n, k) === (k === 'support' ? 'off' : null));
const stays = (n: SceneNode): boolean => Object.entries(n).some(([k, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length) && (FIELDS[k as keyof MeshNode] ?? 'stays') === 'stays');

/** The colours a part shows, each with its filament. */
const coloursOf = (n: SceneNode, p: Project): { hex: string; filamentId: string | null }[] =>
  (n.kind === 'mesh' && n.paint ? paintedColours(n, p) : [{ hex: p.printing.filaments.find((f) => f.id === n.filamentId)?.hex ?? n.color, filamentId: n.filamentId ?? null }]).map((c) => ({ hex: c.hex.toLowerCase(), filamentId: c.filamentId }));

/** What a new part takes over. `cut`: it is a piece of the part of then, or several of then in one. */
export interface Takes { from: SceneNode; cut: boolean; filaments: Map<string, string | null>; /** `near` of the colours whose filament nobody chose (`PaintedColour`). */ nears: Map<string, string> }

/**
 * For each new part (`keys`, as the 3D Splitter names them: "0.2" is the second piece of "0") what it takes over from those it is made of.
 * Null when that cannot be done exactly: then the parts of then have to stay. `painted`: the model was painted with filaments in the 3D Splitter,
 * which knows the filament of each colour itself. Then two filaments of the very same colour are no reason to stay.
 */
export function takesOf(p: Project, sent: readonly Sent[], keys: readonly string[], painted = false): Takes[] | null {
  const nodes = new Map(sent.map((x) => [x, p.nodes[x.id]!])), used = new Set<Sent>(), out: Takes[] = [];
  if ([...nodes.values()].some(stays)) return null;
  for (const key of keys) {
    let of = sent.filter((x) => x.key === key);
    const cut = !of.length || of.length > 1;
    if (!of.length) {
      const longest = Math.max(...sent.filter((x) => key.startsWith(`${x.key}.`)).map((x) => x.key.length));
      of = sent.filter((x) => x.key.length === longest && key.startsWith(`${x.key}.`));
    }
    if (!of.length) of = sent.filter((x) => x.key.startsWith(`${key}.`));
    if (!of.length) of = [...sent];
    of.forEach((x) => used.add(x));
    const from = of.map((x) => nodes.get(x)!), filaments = new Map<string, string | null>();
    if (from.some((n) => takenOf(n) !== takenOf(from[0]!))) return null;
    // Several of the same origin became one: a name given since would go.
    if (of.some((x, i) => from[i]!.name !== x.name && of.some((y) => y !== x && y.key === x.key))) return null;
    const twice = new Set<string>();
    for (const c of from.flatMap((n) => coloursOf(n, p))) {
      if (filaments.has(c.hex) && filaments.get(c.hex) !== c.filamentId) {
        if (!painted) return null; // one colour in two filaments: which is which is gone
        twice.add(c.hex);
      }
      filaments.set(c.hex, c.filamentId);
    }
    for (const hex of twice) filaments.delete(hex);
    const paints = from.flatMap((n) => (n.kind === 'mesh' ? n.paint?.colours ?? [] : [])), nears = new Map(paints.flatMap((c) => (c.near === undefined ? [] : [[c.hex.toLowerCase(), c.near] as const])));
    // Chosen by hand on one of them, it is a choice.
    for (const c of paints) if (c.near === undefined) nears.delete(c.hex.toLowerCase());
    out.push({ from: from[0]!, cut, filaments, nears });
  }
  return sent.every((x) => used.has(x) || isPlain(nodes.get(x)!)) ? out : null;
}

/** Puts it on the new part. A piece of a hidden part is shown: else a cut would seem to have come to nothing. */
export function takeOver(n: MeshNode, { from, cut, filaments, nears }: Takes): void {
  const to = n as unknown as Record<string, unknown>;
  for (const k of TAKEN) if (!(cut && k === 'visible') && from[k as keyof SceneNode] !== undefined) to[k] = structuredClone(from[k as keyof SceneNode]);
  if (!n.paint) {
    // It had no colour of its own in the 3D Splitter either.
    n.color = from.color;
    if (from.filamentId !== undefined) n.filamentId = from.filamentId;
    return;
  }
  n.paint = { ...n.paint, colours: n.paint.colours.map(({ near, ...c }) => { const hex = c.hex.toLowerCase(), had = filaments.get(hex), of = had ? nears.get(hex) : near; return { ...c, filamentId: had ?? c.filamentId, ...(of !== undefined && { near: of }) }; }) };
  n.filamentId = n.paint.colours[0]!.filamentId;
}

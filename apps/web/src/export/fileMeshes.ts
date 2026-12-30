/**
 * The parts of an opened 3MF as they are saved again with its print settings (W-26e): in the frame of their object, with
 * the triangles of the document and everything that was painted on them. Runs in the export worker.
 */
import { MOST_PAINTED, type PartMesh } from '@charm-studio/bambu3mf';
import { transformToMatrix, triangles, type MeshNode, type Project } from '@charm-studio/document';
import { paintStates, renumberPaint } from '@charm-studio/io';
import type { FilePlan } from '@charm-studio/printopt';
import { unpackMarks, type MarkKind } from '../state/marks';
import { leftOfPainted, marksOnText } from './marksOnText';

const ATTRIBUTE: Readonly<Record<MarkKind, string>> = { colour: 'paint_color', support: 'paint_supports', seam: 'paint_seam', fuzzy: 'paint_fuzzy_skin' };
type Point = readonly [number, number, number];
/** The turn and mirroring of a part, without its place: columns of the matrix. */
const turnOf = (n: MeshNode) => { const m = transformToMatrix(n.transform); return [m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!]; };
const turned = (m: readonly number[], [x, y, z]: Point): [number, number, number] => [m[0]! * x + m[3]! * y + m[6]! * z, m[1]! * x + m[4]! * y + m[7]! * z, m[2]! * x + m[5]! * y + m[8]! * z];
const mirrors = (m: readonly number[]) => m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[3]! * (m[1]! * m[8]! - m[2]! * m[7]!) + m[6]! * (m[1]! * m[5]! - m[2]! * m[4]!) < 0;
/**
 * The number a point had in the file. The document keeps it from another origin and in 24 bits, so its last digits are off,
 * and points that were level no longer are. The shortest number that near is the one that was written.
 */
const round = (v: number, big: number): number => {
  const off = Math.max(Math.abs(big), Math.abs(v)) * 2 ** -23;
  for (const d of [1e3, 1e4, 1e5]) { const r = Math.round(v * d) / d; if (Math.abs(r - v) <= off) return r; }
  return Math.round(v * 1e6) / 1e6;
};

/** `shift`: from the part's own origin to the object's, before the part is turned. `place`: added after that. */
function saved(project: Project, n: MeshNode, turn: readonly number[], shift: Point, place: Point, origin: Point, paint: PartMesh['paint']): PartMesh {
  const { positions, indices } = triangles(n), out = new Float64Array(positions.length);
  for (let i = 0; i < out.length; i += 3) {
    const p = turned(turn, [positions[i]! + shift[0], positions[i + 1]! + shift[1], positions[i + 2]! + shift[2]]);
    for (let d = 0; d < 3; d++) out[i + d] = round(p[d]! + place[d]!, positions[i + d]!);
  }
  let left: ReturnType<typeof leftOfPainted> | undefined;
  const marks = new Map<string, Map<number, string>>(), within = new Set<number>(), said = n.filePrint!.marks;
  for (const kind of Object.keys(ATTRIBUTE) as MarkKind[]) {
    if (!said?.[kind] || (kind === 'colour' && !n.paint)) continue;
    let of = unpackMarks(kind, said[kind], indices.length / 3);
    // Where letters and holes for screws are, the triangles are others than the painted ones.
    if (n.texts || n.holes) of = marksOnText(n, kind, of, left ??= leftOfPainted(n));
    if (kind === 'colour') {
      const to = [0, ...n.paint!.colours.map((c) => project.printing.filaments.findIndex((f) => f.id === c.filamentId) + 1)], known = new Map<string, string>();
      if (to.slice(1).some((k) => k < 1 || k > MOST_PAINTED)) throw Error(`Choose one of the first ${MOST_PAINTED} filaments for each colour on ${n.name}.`);
      of = new Map([...of].map(([t, mark]) => {
        let m = known.get(mark);
        if (m === undefined) {
          const states = paintStates(mark, to.length - 1);
          if (!states) throw Error(`The painted places on ${n.name} are damaged.`);
          for (const s of states) if (s) within.add(to[s]!);
          known.set(mark, m = renumberPaint(mark, to));
        }
        return [t, m];
      }));
    }
    marks.set(ATTRIBUTE[kind], of);
  }
  // Seen from outside, the corners go round one way. The painting may have been made for the other way round.
  const inside = mirrors(turn), other = marks.size > 0 && !!said?.mirrored;
  if (marks.size ? other : inside) for (let t = 0; t < indices.length; t += 3) [indices[t], indices[t + 2]] = [indices[t + 2]!, indices[t]!];
  return { positions: out, indices, origin, ...(paint && { paint }), ...(marks.size && { marks, within: [...within] }), ...(marks.size > 0 && inside !== other && { mirrored: true }) };
}

/** Whether two parts have the same shape and painting. Only compared where the plan calls them copies. */
const alike = (a: MeshNode, b: MeshNode) => a.positions === b.positions && a.indices === b.indices && a.paint?.of === b.paint?.of && JSON.stringify(a.filePrint!.marks) === JSON.stringify(b.filePrint!.marks);

/** The meshes for `buildBambuProject`, helper shapes too, and the plan with what depends on them. `meshes`: painted, as the geometry kernel made them. */
export function fileMeshes(project: Project, plan: FilePlan, meshes: ReadonlyMap<string, PartMesh>): { plan: FilePlan; meshes: Map<string, PartMesh> } {
  const out = new Map(meshes), node = (id: string) => { const n = project.nodes[id]; return n?.kind === 'mesh' && n.filePrint?.at ? n : null; };
  const ears = { ...plan.ears }, members = (main: string) => plan.partOf.filter(([, m]) => m === main).map(([id]) => id);
  const inside = new Set(plan.partOf.map(([id]) => id));
  for (const id of meshes.keys()) {
    const main = node(id);
    if (!main || inside.has(id)) continue;
    const set = [id, ...members(id)], at = main.filePrint!.at!, turn = turnOf(main), off = turned(turn, at);
    if (!set.every(node)) continue;
    const origin = main.transform.position.map((v, d) => v - off[d]!) as [number, number, number];
    for (const m of set) {
      const n = node(m)!, own = turnOf(n), mine = n.filePrint!.at!, slot = project.printing.filaments.findIndex((f) => f.id === n.filamentId) + 1;
      const step = turned(turn, [mine[0] - at[0], mine[1] - at[1], mine[2] - at[2]]);
      const still = own.every((v, k) => Math.abs(v - turn[k]!) < 1e-9) && step.every((v, d) => Math.abs(n.transform.position[d]! - main.transform.position[d]! - v) < 0.001);
      const place = n.transform.position.map((v, d) => v - origin[d]!) as [number, number, number], paint = meshes.get(m)?.paint;
      // What is painted in the part's own filament is not painted: a helper shape or a range of heights may still change it.
      const kept = paint && Uint8Array.from(paint, (p) => (p === slot ? 0 : p));
      out.set(m, saved(project, n, own, still ? mine : [0, 0, 0], still ? [0, 0, 0] : place, origin, kept));
    }
    for (const h of plan.helpers) { const n = h.main === id ? node(h.id) : null; if (n) out.set(`${id}/${h.id}`, saved(project, n, turn, n.filePrint!.at!, [0, 0, 0], origin, undefined)); }
    if (ears[id]) ears[id] = ears[id].map(([x, y, z, r]) => [...turned(turn, [x, y, z]), r] as const);
  }
  const copyOf = plan.copyOf.filter(([id, first]) => {
    const a = [id, ...members(id)].map(node), b = [first, ...members(first)].map(node);
    return a.length === b.length && a.every((n, i) => n && b[i] && alike(n, b[i]));
  });
  return { plan: { ...plan, ears, copyOf }, meshes: out };
}

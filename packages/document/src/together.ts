/**
 * Several designs in one, to print them together (owner, 2026-12-16): the stamps of all of them on
 * plates of their own and the cutters on others. `printing.apart` says that a design is laid out that
 * way. Its two sides share the same plate positions in space and are never shown or saved as one.
 */
import { newId } from '@charm-studio/core';
import { printingDefaults } from '@charm-studio/defaults';
import { createProject, setPartsOf } from './project';
import type { FilamentSlot } from './printing';
import type { NodeId, Project, SceneNode } from './types';

/** 'stamps' also holds everything that is not a cutter. */
export type PrintSide = 'stamps' | 'cutters';

type Printed = Pick<Project, 'nodes' | 'rootIds' | 'printing'>;

export const sidesOf = (p: Pick<Project, 'printing'>): readonly PrintSide[] => (p.printing.apart ? ['stamps', 'cutters'] : ['stamps']);

/** The kinds of solid parts in a part, through groups. */
function kindsIn(p: Pick<Project, 'nodes'>, id: NodeId): SceneNode['kind'][] {
  const n = p.nodes[id];
  if (!n || n.role !== 'solid') return [];
  return n.kind === 'group' ? n.childIds.flatMap((c) => kindsIn(p, c)) : [n.kind];
}
const printsWithStamps = (k: SceneNode['kind']) => k === 'stamp' || k === 'handle';

/** Which side a top-level part is on; everything is on the first side of an ordinary design. What is joined to a cutter goes with it. */
export function sideOf(p: Pick<Project, 'nodes' | 'printing'>, id: NodeId): PrintSide {
  if (!p.printing.apart) return 'stamps';
  const kinds = kindsIn(p, id);
  return kinds.includes('cutter') && !kinds.some(printsWithStamps) ? 'cutters' : 'stamps';
}

/** A part made of a stamp or handle joined to a cutter: it cannot go on plates for one of them only. */
export function joinedSet(p: Pick<Project, 'nodes' | 'rootIds'>): SceneNode | undefined {
  const id = p.rootIds.find((r) => { const kinds = kindsIn(p, r); return kinds.includes('cutter') && kinds.some(printsWithStamps); });
  return id ? p.nodes[id] : undefined;
}

/** The design with the parts of the other side hidden; an ordinary design comes back as it is. */
export function onSide<T extends Printed>(p: T, side: PrintSide): T {
  if (!p.printing.apart) return p;
  const nodes = { ...p.nodes };
  for (const id of p.rootIds) if (sideOf(p, id) !== side && nodes[id]!.visible) nodes[id] = { ...nodes[id]!, visible: false };
  // Seen on its own a side is an ordinary design.
  return { ...p, nodes, printing: { ...p.printing, apart: false } };
}

/** Replace every reference to an id, also as a key. Ids are random words, so nothing else equals one. */
function renamed<T>(value: T, ids: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') return (ids.get(value) ?? value) as T;
  if (Array.isArray(value)) return value.map((v) => renamed(v, ids)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [ids.get(k) ?? k, k === 'name' ? v : renamed(v, ids)])) as T;
  return value;
}

/**
 * All parts of these designs in a new one, stamps and cutters apart. The designs themselves are not
 * changed. Parts keep their places, so the caller arranges them; they are unlocked for that. Printer
 * and print quality come from the first design.
 */
export function joinDesigns(designs: readonly Project[], name: string): Project {
  if (!designs.length) throw new Error('Choose at least one design.');
  const out = createProject(name.trim().slice(0, 200) || undefined);
  const filaments: FilamentSlot[] = [];
  const names = new Set<string>();
  const unused = (want: string): string => {
    let n = want;
    for (let i = 2; names.has(n); i++) n = `${want.slice(0, 190)} ${i}`;
    names.add(n);
    return n;
  };
  const printer = designs[0]!.printing.printer?.modelId;
  for (const p of designs) {
    const joined = joinedSet(p);
    if (joined) throw new Error(`In “${p.name}”, the part “${joined.name}” is a stamp and a cutter joined together, so they cannot go on plates of their own. Open that design and take them apart first.`);
    const ids = new Map<string, string>(Object.keys(p.nodes).map((id) => [id, newId()]));
    // The same design can be opened twice: its pieces are not pieces of each other's parts.
    for (const n of Object.values(p.nodes)) if (n.kind === 'group' && n.cut && !ids.has(n.cut)) ids.set(n.cut, newId());
    for (const own of p.printing.filaments) {
      // A nozzle chosen on another printer means nothing on this one.
      const f: FilamentSlot = p.printing.printer?.modelId === printer ? own : { ...own, extruder: 'auto' };
      const same = (a: FilamentSlot) => JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...f, id: '' });
      let slot = filaments.find(same);
      if (!slot) filaments.push(slot = { ...structuredClone(f), id: newId('f') });
      ids.set(f.id, slot.id);
    }
    // Beside other stamps nobody could tell whose an older handle is, so it is written down now.
    const stampOfHandle = new Map(Object.values(p.nodes).filter((n) => n.kind === 'stamp').flatMap((s) => setPartsOf(p, s.id).handleIds.map((h) => [h, s.id] as const)));
    const first = p.printing.filaments[0]?.id;
    for (const [id, n] of Object.entries(p.nodes)) {
      const c = renamed(n, ids) as SceneNode;
      c.name = unused(n.name);
      if (n.parentId === null) {
        c.locked = false;
        // "No filament chosen" means the design's first one, which is not the first one here.
        if (!n.filamentId && first) c.filamentId = ids.get(first)!;
      }
      const stamp = stampOfHandle.get(id);
      if (c.kind === 'handle' && stamp) c.stampId = ids.get(stamp)!;
      out.nodes[c.id] = c;
    }
    out.rootIds.push(...p.rootIds.map((id) => ids.get(id)!));
  }
  if (filaments.length > printingDefaults.maxFilaments) throw new Error(`Together these designs use ${filaments.length} filaments, and one design can have ${printingDefaults.maxFilaments}. Choose fewer designs.`);
  const from = designs[0]!.printing;
  out.printing = { ...out.printing, printer: structuredClone(from.printer), optimisation: structuredClone(from.optimisation), filaments, apart: true };
  return out;
}

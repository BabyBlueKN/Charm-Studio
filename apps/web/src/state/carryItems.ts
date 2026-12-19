/** What can be carried (W-17): a new solid, artwork for a stamp, or an object already in the project. */
import type { Aabb } from '@charm-studio/core';
import { COOKIE_SHAPES, cookieShape, cookieShapeBox, type Region } from '@charm-studio/contours';
import { stampDefaults, studioDefaults } from '@charm-studio/defaults';
import { isEffectivelyLocked, primitiveDefs, topLevelSelection, type NodeId, type PrimitiveKind, type Project } from '@charm-studio/document';
import { pictureRegions, textRegions } from './artworkSources';
import type { ArtworkPayload } from './artwork';
import { boxOf } from './artSnap';
import { libraryFile, loadedLoops } from './cookieLibrary';
import { bodyOf, standing } from './faceSnap';
import { primitiveGhost, type GhostTriangles } from './ghostMesh';
import { newShape, type Placing } from './placement';
import type { XY } from './snapping';

export interface Solid { kind: 'solid'; key: string; label: string; primitive: PrimitiveKind; placing: Placing; ghost: GhostTriangles }
export interface Art {
  kind: 'art';
  key: string;
  label: string;
  payload: ArtworkPayload;
  /** Closed loops centred on (0, 0) at their final size; empty while they are being made. */
  outlines: XY[][];
  /** The finished outlines that will be added; without them the payload is outlined when placed. */
  ready: { regions: readonly Region[]; name: string; origin: 'shape' | 'text' | 'trace' | 'svg' } | null;
  /** The other thing it can do: start a new cookie set. Offered as a button while it is carried. */
  elsewhere?: { text: string; run: () => void };
}
export interface Existing { kind: 'object'; key: string; label: string; id: NodeId; placing: Placing }
export type CarryItem = Solid | Art | Existing;

export const solidItem = (kind: PrimitiveKind): Solid => ({
  kind: 'solid', key: `solid:${kind}`, label: primitiveDefs[kind].label, primitive: kind, placing: newShape(kind), ghost: primitiveGhost(kind, primitiveDefs[kind].defaults),
});

/** Loops of regions, moved so the middle of their bounds is the origin (as `addPieces` centres them). */
function centred(regions: readonly Region[]): XY[][] {
  const b = boxOf(regions.map((g) => g.outer));
  if (!b) return [];
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  return regions.flatMap((g) => [g.outer, ...g.holes].map((r) => r.map(([x, y]): XY => [x - cx, y - cy])));
}

const payloadKey = (p: ArtworkPayload): string => (p.kind === 'shape' ? p.shape : p.kind === 'library' ? p.id : p.kind === 'text' ? p.text : p.file.name);

export function artItem(payload: ArtworkPayload, label: string, elsewhere?: Art['elsewhere']): Art {
  const base: Art = { kind: 'art', key: `art:${payload.kind}:${payloadKey(payload)}`, label, payload, outlines: [], ready: null, ...(elsewhere ? { elsewhere } : {}) };
  if (payload.kind === 'library') return { ...base, outlines: loadedLoops(payload.id) ?? [] };
  if (payload.kind !== 'shape') return base;
  const regions = cookieShape(payload.shape, ...cookieShapeBox(payload.shape, studioDefaults.addPieceShapeMm));
  return { ...base, outlines: centred(regions), ready: { regions, name: COOKIE_SHAPES.find((s) => s.id === payload.shape)?.label.toLowerCase() ?? payload.shape, origin: 'shape' } };
}

/** Make the outlines of text, a picture or a library shape, so the ghost is what will be added. */
export async function prepare({ payload: p }: Art): Promise<Partial<Art>> {
  if (p.kind === 'shape') return {};
  if (p.kind === 'text') {
    const regions = await textRegions(p.text.trim());
    if (!regions.length) throw new Error('That text has no letters that can be drawn.');
    return { outlines: centred(regions), ready: { regions, name: `"${p.text.trim()}"`, origin: 'text' } };
  }
  const file = p.kind === 'library' ? await libraryFile(p.id) : p.file;
  const regions = await pictureRegions(file);
  return { outlines: centred(regions), ready: { regions, name: file.name.replace(/\.[^.]+$/, ''), origin: file.name.toLowerCase().endsWith('.svg') ? 'svg' : 'trace' } };
}

/** Height of artwork that stands on its own, mm: the raised artwork of a stamp. */
export const RAISED_MM = stampDefaults.debossing.detailHeightMm;

/** Loops sorted into outer boundaries and their holes (a loop inside an odd number of others is a hole). */
export function regionsOfLoops(loops: readonly XY[][]): Region[] {
  const inside = ([x, y]: XY, r: readonly XY[]) => {
    let on = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!, b = r[j]!;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on;
    }
    return on;
  };
  const around = loops.map((l, i) => loops.flatMap((o, j) => (i !== j && l.length && inside(l[0]!, o) ? [j] : [])));
  const outer = new Map<number, Region>();
  loops.forEach((l, i) => { if (around[i]!.length % 2 === 0) outer.set(i, { outer: l, holes: [] }); });
  loops.forEach((l, i) => {
    if (around[i]!.length % 2 === 0) return;
    // The innermost loop around a hole is the one it is cut from.
    const of = around[i]!.filter((j) => outer.has(j)).sort((a, b) => around[b]!.length - around[a]!.length)[0];
    if (of !== undefined) (outer.get(of)!.holes as XY[][]).push(l);
  });
  return [...outer.values()];
}

export interface ArtSolid { placing: Placing; ghost: { regions: readonly Region[]; height: number } | null }
const artSolids = new WeakMap<object, ArtSolid>();
/** Artwork as a raised solid of its own: its exact box, and its outlines for the ghost. */
export function artSolid(a: Pick<Art, 'ready' | 'outlines'>): ArtSolid {
  const from = a.ready?.regions ?? a.outlines, known = artSolids.get(from);
  if (known) return known;
  const regions = a.ready?.regions ?? regionsOfLoops(a.outlines);
  const b = boxOf(regions.map((g) => g.outer)) ?? { min: [0, 0], max: [0, 0] };
  const made: ArtSolid = { placing: { body: standing({ min: [b.min[0], b.min[1], 0], max: [b.max[0], b.max[1], RAISED_MM] }) }, ghost: regions.length ? { regions, height: RAISED_MM } : null };
  artSolids.set(from, made);
  return made;
}

/** The selected object, ready to stand on another face, or why it cannot be moved like that. */
export function objectItem(p: Project, selection: readonly NodeId[], bounds: (id: NodeId) => Aabb | undefined, local: (id: NodeId) => Aabb | undefined): { ok: true; item: Existing } | { ok: false; reason: string } {
  const no = (reason: string) => ({ ok: false as const, reason });
  const ids = topLevelSelection(p, selection);
  const n = ids.length === 1 ? p.nodes[ids[0]!] : undefined;
  if (!n) return no(ids.length ? 'Pick up one object at a time.' : 'Select an object first, then pick it up.');
  if (isEffectivelyLocked(p, n.id)) return no(`${n.name} is locked. Unlock it to move it.`);
  if (n.parentId) return no(`${n.name} is part of a group. Pick up the whole group, or ungroup it first.`);
  if (n.kind === 'cutter') return no('A cutter is shaped to fit its stamp and stays flat for printing, so it cannot go on another face. Use Move to shift it.');
  if (n.kind === 'handle') return no('A handle is made to fit its stamp and keeps its printing position, so it cannot go on another face. Use Move to shift it.');
  if (n.kind === 'lockPart') return no('A lock part keeps its printing position, so it cannot go on another face. Use Move to shift it.');
  const world = bounds(n.id), own = local(n.id);
  if (!world || !own) return no(`${n.name} is still being worked out. Try again in a moment.`);
  // Parts of a cookie set are modelled the way they are printed: they only move about on the plate.
  const holdsSet = (id: NodeId): boolean => {
    const c = p.nodes[id];
    return !!c && (c.kind === 'stamp' || c.kind === 'cutter' || c.kind === 'handle' || c.kind === 'lockPart' || (c.kind === 'group' && c.childIds.some(holdsSet)));
  };
  return { ok: true, item: { kind: 'object', key: `object:${n.id}`, label: n.name, id: n.id, placing: { body: bodyOf(n.transform, world, own), except: n.id, plateOnly: holdsSet(n.id) } } };
}

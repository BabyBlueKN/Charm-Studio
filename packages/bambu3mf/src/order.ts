/**
 * The print order of parts that change filament: all together, one on each plate, or one after another with a purge piece next to each. Lays the
 * parts on plates for it. Used for the parts of a figure (`buildFigureProject`) and for the parts of a design (`buildOrderedProject`).
 */
import { slotsOf, outsideNozzle } from './load';
import type { CradleSaid } from './cradle';
import type { TinyColour } from './tinyColour';
import { needsFlexibleTool, arrange, printerById, resolvePreset, toPrinter, toWorld, usableArea, type PartFootprint, type PlateGeometry, type PresetData } from '@charm-studio/catalog';
import { printingDefaults, sliceReachDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, SolidZone } from '@charm-studio/document';
import { movedZones } from './solidRound';
import type { PrintPlan } from '@charm-studio/printopt';
import { buildBambuProject, TOWER_CLEARANCE_MM, TOWER_RESERVE_MM, type BambuExportInput, type BambuExportResult, type PartMesh } from './project';
import { inTurns, purgePiece, type HeadRoom, type PieceZones, type PurgePiece, type PurgeRules } from './purge';
import type { PieceShape } from './pieceShape';
import { highestTop } from './finalJob';
import { onPlate, type Margins } from './sliceReach';
import type { Slopes } from './shapeLayers';
import type { Stood } from './turns';
import { boundsOf, type Hold, type JoinedFoot } from './hold';
import type { Risk } from './safe';
import type { Stand } from './danger';
import type { ThinPost } from './post';
import type { PlateArea } from './layers';
import type { ColourPlate } from './byColour';
import type { PartInput } from './writer';

export interface OrderPart extends PartMesh {
  name: string;
  /** Its filament, counted from 1. `paint` has those of single triangles. */
  filament: number;
  /** `false`: Bambu Studio makes no support for this one, as it brings its own. */
  support?: false;
  /**
   * Its own support as an object by itself, where it stands beside the part as it lies. The slicer then closes the lines of both, so that they only touch; in one object it
   * draws them through where they meet. Not for parts printed one after another.
   */
  beside?: { positions: ArrayLike<number>; indices: ArrayLike<number> };
  /** It stands with a brim this wide, mm. */
  brimMm?: number;
  /** Where its purge piece should stand: the front left corner, from the lowest corner of the part, mm. Without: where the two take the least room. */
  pieceAt?: readonly [number, number];
  /** Stands beside it and is printed with it; its box has room for it. */
  post?: ThinPost;
  /** Support of our own that is printed with it, as it lies. With settings of its own it only touches: see `TOUCHES` in cradle.ts. It may reach lower than the part, which then hangs in it. */
  with?: readonly PartInput[];
  /** A thin sheet round the places where it stands, as it lies. */
  foot?: JoinedFoot;
  /** Solid plastic round its threads and inserts, as it lies. */
  solid?: readonly SolidZone[];
}
/** How parts with several filaments are printed. */
export interface PrintOrder {
  /** One after another ("by object"), each with a purge piece in place of the prime tower. */
  inTurn?: boolean;
  /** Each on a plate, with a prime tower of its own. */
  alone?: boolean;
  /** Plastic of each filament that goes into the purge piece after a change, mm³. */
  purgeMm3?: number;
  /** What the purge pieces are; without, plain blocks. */
  shape?: PieceShape;
  /** One after another, but without purge pieces: the first plastic after a change goes into the part. */
  noPiece?: boolean;
  /** `OrderPart.pieceAt` of the parts of a design, by their ids. */
  pieceAt?: Readonly<Record<string, readonly [number, number]>>;
}
export type PieceArea = PlateArea & { plate: number };
export interface Ordered {
  /** The filaments of each plate, counted from 1. */
  plates: number[][];
  /** Plates printed one part after another, and the plastic in their purge pieces. */
  turns: { plates: number; pieces: number; purgeMm3: number; /** How many of the pieces are something useful, when there are some. */ shaped?: number };
  /** Where the purge pieces and the posts stand, each on its plate, which is counted from 0. */
  pieces: PieceArea[];
  /** Where each part lies, in the order the parts were given. Only with `layoutOnly`. */
  places?: PartPlace[];
  /** The purge pieces to look at. Only with `layoutOnly`. */
  blocks?: PieceBlock[];
  /** The posts beside parts, with the middle of the plate at 0, 0. Only with `layoutOnly`. */
  posts?: PostBlock[];
  /** The joined feet round parts, like the posts. Only with `layoutOnly`. */
  feet?: PostBlock[];
  /** How each part holds on the plate, in the order they were given. */
  holds?: Hold[];
  /** For each part, whether its brim is drawn by us as part of the shape (`ownBrim.ts`): the slicer then prints no brim for it, and none is looked for in the sliced file. */
  ownBrims?: boolean[];
  /** What speaks against each part standing while it prints, in the same order; the slicer's support is not counted. Only with `layoutOnly`. */
  risks?: (Risk | null)[];
  /** How each part stands, measured for the order of danger. With `layoutOnly` only for those that `holds` or `risks` say something of; null: not measured. */
  stands?: (Stand | null)[];
  /** Support of our own for each part, in the same order. */
  cradles?: CradleSaid[];
  /** The colours of each part that are mostly tiny loops, with the filaments as they were given. */
  tiny?: TinyColour[][];
  /** Painted parts are on more plates than they fill, as their colours cannot be loaded at once. */
  parted?: true;
  /** With layers that follow the shape: the parts whose layers stay even all the same: they share a plate with a prime tower, or change color while they print one after another. */
  even?: number[];
  /** Whether each part is so thin that it gets more walls than the rest (`figureStrengthDefaults.thin`), where no number was chosen. */
  thin?: boolean[];
  /** Whether the outer wall of each part prints between two inner ones (`wallOrderDefaults`). Missing: of none. */
  between?: boolean[];
  /** The layers of each part, as the list of heights of the object it is in; null: even ones. Only with `layoutOnly`, and only where some are not even. */
  layering?: (string | null)[];
  /** With `layering`: how each part that follows its shape slopes, so that other places between finer and faster can be shown at once (`layersFor`). */
  slopes?: (Slopes | null)[];
  /** Where the filling is denser, in the coordinates of each part as it lies, and how full each is elsewhere, %. Only with `layoutOnly`, and only where there is such a place or a level. */
  dense?: { lo: [number, number, number]; hi: [number, number, number]; percent: number; /** A place by hand. */ own?: true }[][];
  full?: number[];
  /** Where one object is finished before the next: the objects as they are printed, each with its plate and its parts, and how it stands there. Only with `layoutOnly`. */
  objects?: (Stood & { plate: number; parts: number[] })[];
  /** The room that the head, the rod and the lid need. */
  room?: HeadRoom;
  /** Between two parts of a plate that prints them one after another, for the print head, mm. */
  headMm?: number;
}
/** A post beside a part, and its triangles, with the filament of each as the parts were given. `part`: in the order the parts were given. */
export interface PostBlock extends Pick<PieceBlock, 'part' | 'plate' | 'positions' | 'indices' | 'paint'> { wideMm: number; heightMm: number; /** Of what is printed with a part: so many of the last `indices` hold it, as its joined foot does. The rest only stands by it. */ holds?: number }
/** A purge piece on its plate, with the middle of the plate at 0, 0. */
export interface PieceBlock {
  /** Of which part, in the order the parts were given. */
  part: number;
  plate: number;
  /** Its front left corner, where that may be, and where the lowest corner of its part is. */
  at: [number, number];
  zones: PieceZones;
  from: [number, number];
  /** Without the foot. */
  size: [number, number, number];
  /** What it became: see `PurgePiece`. */
  shape: PieceShape;
  /** Plastic in it, and the changes it is there for. */
  mm3: number;
  changes: number;
  /** Its triangles, with the filament of each as the parts were given. */
  positions: Float32Array;
  indices: Uint32Array;
  paint: Uint8Array;
}
/** `by`: how far a part is moved from where it was given, with the middle of its own plate at 0, 0. */
export interface PartPlace { plate: number; by: [number, number, number]; /** Turned first by so many degrees about the vertical through 0, 0. */ spin?: number; /** Printed by colour: the middle of its box from the middle of the plate, with all that is printed with it, as `FigurePart.stay` is told it. */ mid?: [number, number] }

type Area = { x0: number; y0: number; x1: number; y1: number };
/** The largest straight area beside the places the printer keeps clear, with a margin. */
function clearOf(area: Area, excluded: readonly Area[], margin: number): Area {
  let a = area;
  for (const e of excluded) {
    if (e.x0 >= a.x1 || e.x1 <= a.x0 || e.y0 >= a.y1 || e.y1 <= a.y0) continue;
    a = [{ ...a, x0: e.x1 }, { ...a, x1: e.x0 }, { ...a, y0: e.y1 }, { ...a, y1: e.y0 }].sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))[0]!;
  }
  return { x0: a.x0 + margin, y0: a.y0 + margin, x1: a.x1 - margin, y1: a.y1 - margin };
}
/** What can be used of a plate, for these nozzles. */
export function clearArea(geometry: PlateGeometry, extruders: readonly number[]): { area: Area; heightMm: number } {
  const u = usableArea(geometry, extruders);
  return { area: clearOf(u.area, geometry.excluded, printingDefaults.arrangeEdgeMarginMm), heightMm: u.heightMm };
}
/** The part with the support that is printed with it, as one mesh. */
export function wholeOf(p: Pick<OrderPart, 'positions' | 'indices' | 'paint' | 'filament' | 'with'>): PartMesh {
  if (!p.with?.length) return p;
  const all = joinedMesh([{ name: '', filament: p.filament, settings: {}, mesh: p }, ...p.with], (v) => v);
  return { ...all, positions: Float64Array.from([p, ...p.with.map((w) => w.mesh)].flatMap((m) => Array.from(m.positions))) };
}
/** The filaments a part is printed with, counted from 1: its own, and those of the shapes that come with it. */
export function filamentsIn(p: OrderPart): number[] {
  const used = new Set<number>(), of = ({ indices, paint }: PartMesh, filament: number): void => { for (let t = 0; t < indices.length / 3; t++) { const f = paint?.[t] || filament; if (f) used.add(f); } };
  of(p, p.filament);
  for (const e of [...(p.with ?? []), ...(p.foot ? [p.foot.part] : []), ...(p.post?.parts ?? [])]) if (!e.kind || e.kind === 'normal_part' || e.kind === 'modifier_part') of(e.mesh, e.filament);
  return [...used].sort((a, b) => a - b);
}
export function boxOf(id: string, positions: ArrayLike<number>, extruders: number[]): PartFootprint {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k++) {
    const a = k % 3, v = positions[k]!;
    if (v < min[a]!) min[a] = v;
    if (v > max[a]!) max[a] = v;
  }
  return { id, min, max, extruders };
}
/** The head passes over finished parts when they are printed one after another: what it needs is in the printer's preset. */
export function headRoom(presets: PresetData, machinePreset: string): HeadRoom {
  const head = resolvePreset(presets, 'machine', machinePreset), mm = (key: string): number => Number.parseFloat(String(head[key]));
  return { aroundMm: Math.max(mm('extruder_clearance_max_radius'), mm('extruder_clearance_dist_to_rod') || 0) + 1, underRodMm: mm('extruder_clearance_height_to_rod') - sliceReachDefaults.heightMm, underLidMm: mm('extruder_clearance_height_to_lid') - sliceReachDefaults.heightMm };
}
export const unknownClearance = (printer: string): string => `Bambu Studio does not say how much room the head of the ${printer} needs. Print layer by layer instead.`;
/** Plates called after their colour. `plates`: the filaments of each, counted from 1. */
export const platesNamed = (plates: readonly number[][], slots: readonly Pick<FilamentSlot, 'colourName'>[]): { id: string; name: string }[] =>
  plates.map((list, k) => ({ id: `plate-${k + 1}`, name: list.length === 1 ? slots[list[0]! - 1]!.colourName : `${list.length} colors` }));

export interface LayOutInput {
  parts: readonly OrderPart[];
  /** Of each part, as it lies. */
  boxes: readonly PartFootprint[];
  usedBy: readonly number[][];
  geometry: PlateGeometry;
  /** The number a filament has in the file. */
  numberOf: (filament: number) => number;
  room: HeadRoom;
  rules: PurgeRules & { carryShare: number };
  /** The layers part `i` is printed with: one height, or the top of each. */
  layersOf: (i: number) => number | readonly number[];
  rulesOf?: (i: number) => Partial<PurgeRules>;
  inTurn: boolean;
  alone: boolean;
  /** Parts whose plate gets a prime tower although they are of one filament: their support has another. */
  towered?: readonly boolean[];
  noPiece?: boolean;
  /** Also a part that is alone on its plate keeps its piece, when it became what was asked for. */
  keepAlone?: boolean;
  /** Parts of one filament each, on plates that were planned for them (`colourPlates`): one colour after another. The parts are turned already. The rest is laid as usual, on further plates. */
  coloured?: { plates: readonly ColourPlate[]; brimOf: (i: number) => number };
  /** Source of each part when grouping by file. */
  files?: readonly string[];
  /** What the slicer puts beyond the box of each part by itself, and round its purge piece (`sliceReach.ts`). */
  beyond?: (i: number, piece: PurgePiece | undefined) => { part: Margins; pieceMm: number };
  /** Whether the filaments of these parts can all be loaded at once. */
  loads?: (list: readonly number[]) => boolean;
  /** Printed together: the parts of several colors that have this filament get plates apart from the others. */
  away?: number;
}
export type LaidOut =
  | { ok: false; why: 'head' | 'piece' | 'plate' | 'plates'; names: string[] }
  | { ok: true; towerFallback?: true; plateOf: Map<string, number>; meshes: Map<string, PartMesh>; extra: Map<string, PartInput[]>; plates: number[][]; turns: Set<number>; order: string[]; info: Ordered['turns']; pieces: PieceArea[]; blocks: PieceBlock[]; posts: PostBlock[]; feet: PostBlock[]; /** Painted parts were put on more plates, as their colours cannot be loaded at once. */ parted?: true; /** With `coloured`: the parts of each object, in the order the objects are printed. */ joined?: string[][] };

/**
 * Painted parts in as few groups as can be loaded at once: the one with the most colours first, then each to the group that needs the fewest more for it. One that has too many by
 * itself is alone: another plate does not help it.
 */
export function byLoad(list: readonly number[], usedBy: readonly (readonly number[])[], loads: (list: readonly number[]) => boolean): number[][] {
  if (loads(list)) return [[...list]];
  const groups: { of: number[]; has: Set<number> }[] = [];
  for (const i of [...list].sort((a, b) => usedBy[b]!.length - usedBy[a]!.length || a - b)) {
    const more = (g: { has: Set<number> }): number => usedBy[i]!.filter((f) => !g.has.has(f)).length, to = groups.filter((g) => loads([...g.of, i])).sort((a, b) => more(a) - more(b))[0];
    if (to) { to.of.push(i); for (const f of usedBy[i]!) to.has.add(f); } else groups.push({ of: [i], has: new Set(usedBy[i]) });
  }
  return groups.map((g) => g.of.sort((a, b) => a - b));
}

/** Where the parts were laid, told from the points that go into the file. */
export function placesOf(parts: readonly OrderPart[], boxes: readonly PartFootprint[], laid: Extract<LaidOut, { ok: true }>, geometry: PlateGeometry): PartPlace[] {
  return parts.map((p, i) => {
    const { id } = boxes[i]!, plate = laid.plateOf.get(id)!, to = laid.meshes.get(id)!.positions, by = [0, 1, 2].map((k) => (p.positions.length ? to[k]! - p.positions[k]! : 0));
    return { plate, by: [by[0]! - plate * geometry.pitchMm, by[1]!, by[2]!] };
  });
}

type Sized = { id: string; x0: number; y0: number; w: number; d: number };
/** Whether parts that stay where they are leave the print head its room when each has the size of `now` in place of `was`, both from the part's own corner. */
function staysClear(placed: readonly { id: string; plate: number; x: number; y: number }[], was: readonly Sized[], now: readonly Sized[], wide: number, deep: number, gap: number): boolean {
  const E = 1e-6, on = placed.map(({ id, plate, x, y }) => { const a = was.find((s) => s.id === id)!, b = now.find((s) => s.id === id)!, X = x - a.x0 + b.x0, Y = y - a.y0 + b.y0; return { plate, x0: X, y0: Y, x1: X + b.w, y1: Y + b.d, from: y, to: y + a.d }; });
  return on.every((p, i) => p.x0 >= -E && p.y0 >= -E && p.x1 <= wide + E && p.y1 <= deep + E && on.slice(i + 1).every((q) => {
    if (q.plate !== p.plate || p.y1 + gap <= q.y0 + E || q.y1 + gap <= p.y0 + E) return true;
    // Beside each other: only within a row, whose tall part is printed last (`inTurns`).
    return p.from < q.to && q.from < p.to && (p.x1 + gap <= q.x0 + E || q.x1 + gap <= p.x0 + E);
  }));
}

export const towerNotice = () => ({ severity: 'info' as const, towerFallback: true as const, message: 'The plain tower stays because the useful shape does not fit.' });

/** The parts of one colour by colour, then those with several, which share plates or (`alone`) have one each. */
export function layOut(inp: LayOutInput): LaidOut {
  const made = new Map<string, PurgePiece | null>(), { shape = 'block' } = inp.rules, lay = (shaped: ReadonlySet<number>): LaidOut => {
    const laid = layOnce(inp, shaped, made);
    // No room for a purge piece where it was put: then all stand where they take the least.
    return laid.ok || !inp.parts.some((p) => p.pieceAt) ? laid : layOnce({ ...inp, parts: inp.parts.map(({ pieceAt: _, ...p }) => p) }, shaped, made);
  };
  let best = lay(new Set());
  if (shape === 'block' || !best.ok) return best;
  // Something useful is larger than a block. It never costs a further plate, or a part its piece: there the block stays. The highest are asked first.
  const shaped = new Set<number>();
  let towerFallback = false;
  const asked = inp.keepAlone && !inp.noPiece ? inp.parts.flatMap((_, part) => (inp.usedBy[part]!.length > 1 ? [{ part, high: inp.boxes[part]!.max[2] - inp.boxes[part]!.min[2] }] : [])) : best.blocks.map((b) => ({ part: b.part, high: b.size[2] }));
  for (const { part } of asked.sort((a, b) => b.high - a.high || a.part - b.part)) {
    const next = lay(new Set([...shaped, part]));
    const block = next.ok && next.blocks.find((b) => b.part === part);
    if (!next.ok || !block || next.plates.length > best.plates.length || next.blocks.length < best.blocks.length || block.shape !== shape ||
        block.size[2] > clearArea(inp.geometry, inp.boxes[part]!.extruders).heightMm) {
      towerFallback = true;
      continue;
    }
    best = next;
    shaped.add(part);
  }
  return towerFallback && inp.keepAlone ? { ...best, towerFallback } : best;
}
/** `shaped`: the parts whose piece has the shape of the rules, the others get a block. `made`: the pieces that were worked out already. */
function layOnce({ parts, boxes, usedBy, geometry, numberOf, room, rules, layersOf, rulesOf, inTurn, alone, towered, noPiece, keepAlone, coloured, loads, files, away, beyond }: LayOutInput, shaped: ReadonlySet<number>, made: Map<string, PurgePiece | null>): LaidOut {
  const no = (why: Extract<LaidOut, { ok: false }>['why'], names: string[] = []): LaidOut => ({ ok: false, why, names });
  if (inTurn || coloured?.plates.some((p) => p.length > 1)) {
    const limits = { 'rod height': room.underRodMm, 'lid height': room.underLidMm, 'head clearance': room.aroundMm };
    const missing = Object.entries(limits).filter(([, n]) => !Number.isFinite(n) || n <= 0).map(([key]) => key);
    if (missing.length) return no('head', missing);
  }
  /** Each in the coordinates of its part, whose lowest corner is moved to 0, 0, 0. */
  const pieces = new Map<number, PurgePiece>(), /** Where a piece was put elsewhere: the one it would have. */ usual = new Map<number, PurgePiece>();
  if (inTurn && !noPiece) parts.forEach((p, i) => {
    if (usedBy[i]!.length < 2) return;
    const { min } = boxes[i]!, shape = shaped.has(i) ? rules.shape! : 'block', meshOf = () => { const { positions, indices, paint } = wholeOf(p); return { positions: Float64Array.from(positions, (v, k) => v - min[k % 3]!), indices, filament: p.filament, ...(paint && { paint }) }; }, make = (at?: OrderPart['pieceAt']): PurgePiece | null => {
      const key = `${i} ${shape} ${at ?? ''}`, had = made.get(key), q = had === undefined ? purgePiece(meshOf(), layersOf(i), { ...rules, ...rulesOf?.(i), shape }, at, (p.post ?? p.foot) && joinedMesh([...(p.post?.parts ?? []), ...(p.foot ? [p.foot.part] : [])], (v, k) => v - min[k]!)) : had;
      made.set(key, q);
      return q;
    }, piece = make(p.pieceAt);
    if (piece) pieces.set(i, piece);
    if (piece && p.pieceAt) usual.set(i, make()!);
  });
  const groups = new Map<string, number[]>(), planned = new Set(coloured?.plates.flatMap((p) => p.flatMap((o) => o.map((m) => m.part))));
  parts.forEach((_, i) => {
    if (planned.has(i)) return;
    const one = usedBy[i]!.length === 1, key = alone && (!one || towered?.[i]) ? `part ${i}` : one ? String(usedBy[i]![0]) : 'several';
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const many = groups.get('several'), byFile = new Map<string, number[]>();
  if (many && !inTurn) for (const i of many) {
    const file = files?.[i] ?? '';
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file)!.push(i);
  }
  const sides = [...byFile.values()].flatMap((list) => [false, true].map((on) => list.filter((i) => usedBy[i]!.includes(away ?? 0) === on)).filter((l) => l.length > 0));
  const apart = sides.flatMap((l) => (loads ? byLoad(l, usedBy, loads) : [l]));
  if (apart.length > 1) { groups.delete('several'); apart.forEach((list, k) => groups.set(`several ${k}`, list)); }
  const meshes = new Map<string, PartMesh>(), plateOf = new Map<string, number>(), plates: number[][] = [], extra = new Map<string, PartInput[]>(), turns = new Set<number>(), order: string[] = [], stand: PieceArea[] = [], blocks: PieceBlock[] = [], posts: PostBlock[] = [], feet: PostBlock[] = [], inPiece = ({ mm3 }: PurgePiece): number => mm3.full + mm3.carry * rules.carryShare;
  const painted = (p: Pick<PartMesh, 'paint'>) => (p.paint ? { paint: Uint8Array.from(p.paint, (f) => (f ? numberOf(f) : 0)) } : {});
  /** The part where it was laid, and its post with it. */
  const lay = (i: number, plate: number, by: readonly [number, number, number?]): void => {
    const p = parts[i]!, { id } = boxes[i]!, to = (v: number, k: number): number => v + (by[k] ?? 0);
    meshes.set(id, { indices: p.indices, positions: Float64Array.from(p.positions, (v, j) => to(v, j % 3)), ...painted(p), ...(p.marks && { marks: p.marks }) });
    const besides = (all: readonly PartInput[]): PartInput[] => all.map((e) => ({ ...e, filament: numberOf(e.filament), mesh: { ...e.mesh, positions: Float64Array.from(e.mesh.positions, (v, j) => to(v, j % 3)), ...painted(e.mesh) } }));
    const aids = [...(p.with ?? []), ...(p.foot ? [p.foot.part] : [])];
    if (aids.length) {
      extra.set(id, besides(aids));
      const holding = aids.filter((e) => !e.loose && !e.brim), holds = holding.reduce((n, e) => n + e.mesh.indices.length, 0);
      feet.push({ part: i, plate, wideMm: 0, heightMm: 0, ...(holds > 0 && { holds }), ...joinedMesh([...aids.filter((e) => !holding.includes(e)), ...holding], (v, k) => to(v, k) - (k ? 0 : plate * geometry.pitchMm)) });
    }
    if (!p.post) return;
    const { x0, y0, x1, y1, wideMm, heightMm } = p.post, [a, b] = toPrinter(geometry, plate, x0 + by[0], y0 + by[1]), [c, d] = toPrinter(geometry, plate, x1 + by[0], y1 + by[1]);
    extra.set(id, [...(extra.get(id) ?? []), ...besides(p.post.parts)]);
    stand.push({ plate, x0: a, y0: b, x1: c, y1: d });
    posts.push({ part: i, plate, wideMm, heightMm, ...joinedMesh(p.post.parts, (v, k) => to(v, k) - (k ? 0 : plate * geometry.pitchMm)) });
  };
  const areaOf = (i: number): Area => clearArea(geometry, boxes[i]!.extruders).area, tower = TOWER_RESERVE_MM + 2 * TOWER_CLEARANCE_MM + 8;
  const besideTower = (i: number, a: Area): boolean => { const { min, max } = boxes[i]!, w = max[0] - min[0], d = max[1] - min[1]; return (d + tower <= a.y1 - a.y0 && w <= a.x1 - a.x0) || (w + tower <= a.x1 - a.x0 && d <= a.y1 - a.y0); };
  let purged = 0;
  /** In the corner of a plate of its own, which leaves the most room for a prime tower. */
  const inCorner = (i: number, k: number, a: Area): void => {
    const { id, min } = boxes[i]!, [x, y] = toWorld(geometry, k, a.x0, a.y0);
    plateOf.set(id, k);
    order.push(id);
    plates[k] = usedBy[i]!;
    lay(i, k, [x - min[0], y - min[1]]);
    pieces.delete(i);
  };
  const together: string[][] = [];
  coloured?.plates.forEach((objects, k) => {
    if (objects.length > 1) turns.add(k);
    for (const list of objects) {
      together.push(list.map((m) => boxes[m.part]!.id));
      for (const m of list) {
        const { id, min } = boxes[m.part]!, a = areaOf(m.part), [wx, wy] = toWorld(geometry, k, a.x0 + m.x, a.y0 + m.y), brim = coloured.brimOf(m.part);
        plateOf.set(id, k);
        plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[m.part]!])].sort((x, y) => x - y);
        // As one object they all have to stand on the plate as they are given.
        lay(m.part, k, [wx - min[0] - brim, wy - min[1] - brim, -min[2]]);
        order.push(id);
      }
    }
  });
  for (const [key, list] of groups) {
    if (inTurn && key === 'several') {
      const area = areaOf(list[0]!), first = plates.length, wide = area.x1 - area.x0, deep = area.y1 - area.y0;
      // With its piece, from the part's own lowest corner.
      const sizesWith = (of: ReadonlyMap<number, PurgePiece>) => list.map((i) => {
        const { min, max } = boxes[i]!, q = of.get(i), x0 = Math.min(0, q?.x0 ?? 0), y0 = Math.min(0, q?.y0 ?? 0), w = Math.max(max[0] - min[0], q?.x1 ?? 0) - x0, d = Math.max(max[1] - min[1], q?.y1 ?? 0) - y0, more = beyond?.(i, q), side = (own: number, piece: number | undefined): number => Math.max(0, own, piece === undefined ? 0 : piece + more!.pieceMm);
        // With what the slicer puts round both by itself.
        const [left, right] = more ? onPlate(side(more.part.left + x0, q && x0 - q.x0), side(max[0] - min[0] + more.part.right - w - x0, q && q.x1 - w - x0), w, wide) : [0, 0], [front, back] = more ? onPlate(side(more.part.front + y0, q && y0 - q.y0), side(max[1] - min[1] + more.part.back - d - y0, q && q.y1 - d - y0), d, deep) : [0, 0];
        return { id: boxes[i]!.id, i, x0: x0 - left, y0: y0 - front, w: w + left + right, d: d + front + back, // The head passes over what is really printed: the last layer, the post in the box, the purge piece.
          h: Math.max(highestTop(layersOf(i), max[2] - min[2]), ...(q?.parts ?? []).map((e) => boundsOf([e.mesh]).hi[2]!)) };
      });
      // One that is too large together with its piece has a plate of its own, where Bambu Studio's tower needs less room.
      const onPlates = (sizes: ReturnType<typeof sizesWith>) => { const large = sizes.filter((s) => s.w > wide || s.d > deep); return { sizes, large, none: large.filter((s) => !besideTower(s.i, area)), placed: inTurns(sizes.filter((s) => !large.includes(s)), wide, deep, room) }; };
      const wished = sizesWith(pieces), asUsual = usual.size ? onPlates(sizesWith(new Map([...pieces, ...usual]))) : null;
      // A piece that was put elsewhere leaves every part where it is, as long as the print head has its room; else all are laid anew.
      const { sizes, large, none, placed } = asUsual?.placed && !asUsual.none.length && staysClear(asUsual.placed, asUsual.sizes, wished, wide, deep, room.aroundMm) ? asUsual : onPlates(wished);
      if (none.length || !placed) return no('piece', none.map((s) => parts[s.i]!.name));
      // Split only overloaded plates. Each subset keeps its order and head clearance.
      if (loads) {
        const at = new Map(sizes.map((s) => [s.id, s.i]));
        const moves = new Map(placed.map((m) => [at.get(m.id)!, m]));
        const onPlate = new Map<number, number[]>();
        for (const [i, move] of moves) {
          if (!onPlate.has(move.plate)) onPlate.set(move.plate, []);
          onPlate.get(move.plate)!.push(i);
        }
        let next = Math.max(-1, ...onPlate.keys()) + 1;
        for (const indices of onPlate.values()) {
          for (const group of byLoad(indices, usedBy, loads).slice(1)) {
            for (const i of group) moves.get(i)!.plate = next;
            next++;
          }
        }
      }
      // A part alone on its plate prints by layer anyway: Bambu Studio's own tower wastes less there, when it finds room.
      const lone = (k: number): boolean => placed.filter((m) => m.plate === k).length === 1;
      for (const m of placed) {
        const s = sizes.find((v) => v.id === m.id)!, k = first + m.plate, { min } = boxes[s.i]!;
        if (lone(m.plate) && !(keepAlone && pieces.get(s.i)?.shape === rules.shape) && besideTower(s.i, area)) {
          inCorner(s.i, k, area);
          continue;
        }
        const [wx, wy] = toWorld(geometry, k, area.x0 + m.x - s.x0, area.y0 + m.y - s.y0);
        plateOf.set(m.id, k);
        turns.add(k);
        order.push(m.id);
        plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[s.i]!])].sort((a, b) => a - b);
        lay(s.i, k, [wx - min[0], wy - min[1]]);
        const piece = pieces.get(s.i);
        if (!piece) continue;
        const [x0, y0] = toPrinter(geometry, k, wx + piece.x0, wy + piece.y0), [x1, y1] = toPrinter(geometry, k, wx + piece.x1, wy + piece.y1);
        stand.push({ plate: k, x0, y0, x1, y1 });
        blocks.push(blockOf(piece, s.i, k, [wx - k * geometry.pitchMm, wy], inPiece(piece)));
        purged++;
        extra.set(m.id, [...(extra.get(m.id) ?? []), ...piece.parts.map((e) => ({ ...e, filament: numberOf(e.filament), mesh: { ...e.mesh, positions: Float64Array.from(e.mesh.positions, (v, j) => v + [wx, wy, min[2]][j % 3]!) } }))]);
      }
      for (const s of large) inCorner(s.i, plates.length, area);
      continue;
    }
    if (alone && (usedBy[list[0]!]!.length > 1 || towered?.[list[0]!])) {
      const i = list[0]!, a = areaOf(i), { min, max } = boxes[i]!, side = (k: 0 | 1): number => ((k ? a.y1 - a.y0 : a.x1 - a.x0) - (max[k] - min[k])) / 2;
      // In the middle it leaves no room for its tower on any side.
      if (Math.max(side(0), side(1)) < tower && besideTower(i, a)) {
        inCorner(i, plates.length, a);
        continue;
      }
    }
    const r = arrange(geometry, list.map((i) => boxes[i]!), [], { spacingMm: printingDefaults.arrangeSpacingMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: printingDefaults.maxPlates, plateCount: 1 });
    const out = [...r.tooLarge, ...r.noRoom].map((id) => parts[boxes.findIndex((b) => b.id === id)]!.name);
    if (out.length) return no('plate', out);
    const first = plates.length;
    for (const m of r.moves) {
      const i = boxes.findIndex((b) => b.id === m.id), k = first + m.plate;
      plateOf.set(m.id, k);
      plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[i]!])].sort((a, b) => a - b);
      // `moves` are for plates side by side, as `buildBambuProject` expects them: later groups start further on.
      lay(i, k, [m.dx + first * geometry.pitchMm, m.dy]);
      order.push(m.id);
    }
  }
  if (plates.length > printingDefaults.maxPlates) return no('plates');
  const purgeMm3 = [...pieces.values()].reduce((n, q) => n + inPiece(q), 0);
  return { ok: true, plateOf, meshes, extra, plates, turns, order, info: { plates: turns.size, pieces: purged, purgeMm3, ...(blocks.some((b) => b.shape !== 'block') && { shaped: blocks.filter((b) => b.shape !== 'block').length }) }, pieces: stand, blocks, posts, feet, ...(apart.length > sides.length && { parted: true as const }), ...(together.length && { joined: together }) };
}
/** Several volumes as one, with the filament of each triangle. */
function joinedMesh(list: readonly PartInput[], to: (v: number, axis: number) => number): { positions: Float32Array; indices: Uint32Array; paint: Uint8Array } {
  const positions = new Float32Array(list.reduce((n, e) => n + e.mesh.positions.length, 0)), indices = new Uint32Array(list.reduce((n, e) => n + e.mesh.indices.length, 0)), paint = new Uint8Array(indices.length / 3);
  let p = 0, t = 0;
  for (const { mesh, filament } of list) {
    for (let i = 0; i < mesh.indices.length / 3; i++) paint[t / 3 + i] = mesh.paint?.[i] || filament;
    for (let i = 0; i < mesh.indices.length; i++) indices[t + i] = p / 3 + mesh.indices[i]!;
    for (let i = 0; i < mesh.positions.length; i++) positions[p + i] = to(mesh.positions[i]!, i % 3);
    p += mesh.positions.length;
    t += mesh.indices.length;
  }
  return { positions, indices, paint };
}
function blockOf(q: PurgePiece, part: number, plate: number, from: [number, number], mm3: number): PieceBlock {
  const [x, y] = from, { positions, indices, paint } = joinedMesh(q.parts, (v, k) => v + [x, y, 0][k]!);
  return { part, plate, from, at: [q.at[0] + x, q.at[1] + y], size: q.size, shape: q.shape, mm3, changes: q.changes, positions, indices, paint,
    zones: { behindY: q.zones.behindY + y, besideY: q.zones.besideY + y, leftX: q.zones.leftX + x, rightX: q.zones.rightX + x } };
}

/* ------------------------------------------------------------------ the parts of a design */

export type OrderedResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & Ordered);

/** The top of every layer Bambu Studio makes for a part of this height, from the plan. */
function layerTops(first: number, normal: number, ranges: readonly { minZ: number; maxZ: number; height: number }[], heightMm: number): number[] {
  const tops = [first];
  for (let z = first; ;) {
    const h = ranges.find((v) => z >= v.minZ - 1e-6 && z < v.maxZ - 1e-6)?.height ?? normal;
    // A layer is there when the part reaches its middle.
    if (!(h > 0) || z + h / 2 > heightMm) break;
    tops.push(z += h);
  }
  return tops;
}

const number = (v: unknown, or: number): number => { const n = Number.parseFloat(String(v)); return Number.isFinite(n) ? n : or; };
/** The top of every layer of a part, from the plan and the print profile. */
export function layersOfPart(presets: PresetData, plan: PrintPlan, b: PartFootprint, heightMm = b.max[2] - b.min[2]): number[] {
  const process = { ...resolvePreset(presets, 'process', plan.process.name), ...plan.globalSettings }, q = plan.objects.find((o) => o.id === b.id), normal = number(q?.settings.layer_height ?? process.layer_height, plan.structuralLayerMm);
  return layerTops(number(process.initial_layer_print_height, normal), normal, (q?.ranges ?? []).map((r) => ({ minZ: r.minZ, maxZ: r.maxZ, height: number(r.settings.layer_height, normal) })), heightMm);
}

/** Solid layers above and below in a part, as its profile has them: thinner layers have more solid ones below a flat face. `least`: never fewer. */
export function shellsOfPart(presets: PresetData, plan: PrintPlan, id: string, tops: readonly number[], least: PurgeRules['shells']): PurgeRules['shells'] {
  const own = { ...resolvePreset(presets, 'process', plan.process.name), ...plan.globalSettings, ...plan.objects.find((o) => o.id === id)?.settings }, thin = Math.min(...tops.map((z, k, t) => z - (t[k - 1] ?? 0)));
  const count = (side: 'top' | 'bottom'): number => Math.max(least[side], number(own[`${side}_shell_layers`], 0), Math.ceil(number(own[`${side}_shell_thickness`], 0) / thin - 1e-6));
  return { top: count('top'), bottom: count('bottom') };
}

/**
 * The parts of a design as `buildBambuProject` saves them, but laid on plates anew for this print order. Parts of one colour lie on plates of
 * their own colour. The plan is made without shared layers: no plate has a prime tower for several parts.
 */
export function buildOrderedProject(inp: BambuExportInput, { inTurn, alone, purgeMm3, shape, noPiece, pieceAt }: PrintOrder): OrderedResult {
  const { project, geometry, plan, presets } = inp, slots = project.printing.filaments, name = printerById(inp.catalog, project.printing.printer?.modelId ?? '')?.name ?? 'printer';
  const fail = (message: string): OrderedResult => ({ ok: false, issues: [{ severity: 'error', message }] });
  const ids = project.rootIds.filter((id) => project.nodes[id] && inp.meshes.has(id));
  const parts = ids.map((id): OrderPart => ({ ...inp.meshes.get(id)!, name: project.nodes[id]!.name, filament: Math.max(0, slots.findIndex((f) => f.id === project.nodes[id]!.filamentId)) + 1, ...(pieceAt?.[id] && { pieceAt: pieceAt[id] }) }));
  const usedBy = parts.map(filamentsIn), all = geometry.extruders.map((_, i) => i), sizeOf = (i: number): number => { const { area: a } = geometry.extruders[i]!; return (a.x1 - a.x0) * (a.y1 - a.y0); };
  // One filament prints from its own nozzle, or from the one that reaches furthest.
  const reach = (used: readonly number[]): number[] => { const own = slots[used[0]! - 1]?.extruder ?? 'auto'; return used.length > 1 ? all : [own === 'auto' ? [...all].sort((a, b) => sizeOf(b) - sizeOf(a))[0]! : own]; };
  const boxes = parts.map((p, i) => boxOf(ids[i]!, p.positions, reach(usedBy[i]!)));
  const D = splitterDefaults.purge;
  const layers = boxes.map((b) => layersOfPart(presets, plan, b)), room = headRoom(presets, plan.machinePreset.name);
  const model = printerById(inp.catalog, project.printing.printer?.modelId ?? '');
  const capacity = slotsOf(model).length + Number(outsideNozzle(model) !== null);
  const thick = (f: number) => !!slots[f - 1] && needsFlexibleTool(model, inp.catalog, slots[f - 1]!);
  const loads = (list: readonly number[]) => new Set(list.flatMap((i) => usedBy[i]!).filter((f) => !thick(f))).size <= capacity;
  const over = usedBy.findIndex((_, i) => !loads([i]));
  if (inTurn && model?.tools && over >= 0) return fail(`${parts[over]!.name} needs ${usedBy[over]!.filter((f) => !thick(f)).length} colors. The ${name} holds ${capacity}. Choose fewer colors.`);
  const laid = layOut({ parts, boxes, usedBy, geometry, ...(inTurn && { loads }), numberOf: (f) => f, room, rules: { ...D, ...(purgeMm3 && { volumeMm3: purgeMm3 }), ...(shape && { shape }) }, layersOf: (i) => layers[i]!, rulesOf: (i) => ({ shells: shellsOfPart(presets, plan, ids[i]!, layers[i]!, D.shells) }), inTurn: !!inTurn, alone: !!alone && !inTurn, ...(noPiece && { noPiece }) });
  if (!laid.ok) {
    const { names } = laid, one = names.length === 1, which = `${names.map((n) => `"${n}"`).join(', ')} ${one ? 'does' : 'do'} not fit on the plate of the ${name}`;
    if (laid.why === 'head') return fail(unknownClearance(name));
    if (laid.why === 'plates') return fail(`The parts need more than ${printingDefaults.maxPlates} plates in this print order. Choose another one.`);
    return fail(laid.why === 'piece' ? `${which} together with the purge piece. Choose another print order, or make ${one ? 'it' : 'them'} smaller.` : `${which}. Make ${one ? 'it' : 'them'} smaller first.`);
  }
  const { plateOf, meshes, extra, plates, turns, order, info } = laid;
  // Laid anew, the zones go with their part.
  const zones = inp.zones && new Map([...inp.zones].flatMap(([id, list]) => {
    const from = inp.meshes.get(id)?.positions, to = meshes.get(id)?.positions;
    return from && to ? [[id, movedZones(list, (p) => [p[0] + to[0]! - from[0]!, p[1] + to[1]! - from[1]!, p[2] + to[2]! - from[2]!])] as const] : [];
  }));
  const r = buildBambuProject({
    ...inp, ...(zones && { zones }), plateOf, meshes, ...(turns.size && { inTurn: turns, extra }),
    project: { ...project, rootIds: inTurn ? order : ids, printing: { ...project.printing, plates: platesNamed(plates, slots) } },
  });
  if (r.ok && laid.towerFallback) r.issues.push(towerNotice());
  return r.ok ? { ...r, plates, turns: info, pieces: laid.pieces, ...(inp.layoutOnly && { places: placesOf(parts, boxes, laid, geometry), blocks: laid.blocks, ...(turns.size && { headMm: room.aroundMm }) }) } : r;
}

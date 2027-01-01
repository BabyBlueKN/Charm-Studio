/** The parts of a file, one by one as they are printed, for a list of parts of several files (print/sheet.ts). */
import { SOLID_NAME, type FigureInput } from '@charm-studio/bambu3mf';
import { holdDefaults, sheetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { connect, flatWayUp, laid, layDown } from '@charm-studio/mesh';
import { isHelper, type Shape } from '../state/read3mf';
import type { SlicerSettings, SolidPlace } from '@charm-studio/io';
import { placesNow, placesOn } from '../split/solid';
import type { OwnValues } from '@charm-studio/printopt';
import { withPainted } from './painting';
import { saferWay, type Vec3 } from './saferWay';
import type { Marks } from './supportPaint';
import { howInFile, type FileHow } from './fileHow';

type Part = FigureInput['parts'][number] & { hidden?: Uint8Array };
/** `part`: its filaments are the places in `hexes`, from 1. */
export interface SheetPart { name: string; part: Part; hexes: readonly string[]; /** Its plate in the file, from 1. */ plate?: number; /** It had more colours than are kept: it prints in the main one. */ many?: true; /** The points as they stood in the file, for laying it the other way. */ stood?: Float32Array; flat: boolean; /** Support painted by the maker of its file, where that file has support on. It counts once it is in `support`. */ drawn?: Marks; /** Where support was painted (supportPaint.ts). `turned`: the part lies another way since. */ support?: { marks: Marks; turned?: true }; /** Its points before it was turned so that it stands (saferWay.ts), with those of what is printed with it. */ was?: { positions: ArrayLike<number>; with: readonly ArrayLike<number>[] }; /** How it prints by the word of its file. */ file?: FileHow }
export interface SheetPartSaid { id: string; name: string; /** Its top is rounded and shows from this height up, mm (`roundTop`). */ roundTop?: number; hexes: string[]; /** Prints in several colours. */ painted: boolean; plate?: number; many?: true; /** Wide, deep, high, as it lies. */ sizeMm: [number, number, number]; /** Whether it lies the best way up; null: that is not known here. */ flat: boolean | null; /** It is known which of its faces are hidden. */ hides?: true; /** What was chosen for it on the page it comes from (`EACH_KEYS`). */ own?: OwnValues; /** It was turned so that it stands. */ away?: true; /** Support was painted on it; `times` counts how often that changed. */ support?: { here: boolean; turned: boolean; times: number }; /** How it prints by the word of its file. */ file?: FileHow }
/** How one part prints, where that is not as for all. */
export interface PartHow { /** No support from the slicer, but where it was painted. */ support?: 'none'; walls?: number; /** Every flat top is ironed. */ smooth?: true; /** Its layers start on a hidden face. */ seam?: true; /** A brim and a joined foot. */ foot?: true; /** Its layers, its filling and its turn (`EACH_KEYS`). */ own?: OwnValues }
const seams = new WeakMap<Uint8Array, Map<number, string>>();
/** Layers start where this is painted, wherever they pass it. */
function seamOn(hidden: Uint8Array): Map<number, string> { let known = seams.get(hidden); if (!known) seams.set(hidden, (known = new Map(Array.from(hidden).flatMap((h, t) => (h ? [[t, '4'] as const] : []))))); return known; }
/**
 * A part with what was chosen and painted for it. `bare`: support is off for all.
 * `lidAsked`: in the list of several files the smooth support comes only where its row is ticked (`own_cradle`), not by itself.
 */
export function howOf(part: Part, how: PartHow | undefined, marks: Marks | undefined, bare: boolean): Part {
  const painted = withPainted(part, marks, bare || how?.support === 'none'), list = new Map<string, ReadonlyMap<number, string>>(painted.marks);
  if (how?.seam && part.hidden) list.set('paint_seam', seamOn(part.hidden));
  const own = { ...part.own, ...how?.own, ...(how?.walls && { wall_loops: String(how.walls) }), ...(how?.smooth && { ironing_type: 'top' }), ...(how?.foot && { brim_type: 'outer_only', brim_width: String(holdDefaults.brimMm), joined_foot: '1' }) };
  return { ...painted, lidAsked: true as const, ...(list.size && { marks: list }), ...(Object.keys(own).length && { own }) };
}

const hexOf = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0').toUpperCase()}`;
const boxOf = (p: ArrayLike<number>): { lo: number[]; hi: number[] } => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); } return { lo, hi }; };
export const sizeOf = (p: ArrayLike<number>): [number, number, number] => { const { lo, hi } = boxOf(p); return hi.map((v, k) => v - lo[k]!) as [number, number, number]; };
/** In the middle and on the plate. */
function stoodOn(p: Float32Array): Float32Array { const { lo, hi } = boxOf(p), by = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, lo[2]!]; return p.map((v, i) => v - by[i % 3]!); }
/** Lying on its best side, or as it stood. */
export function turnedTo(stood: Float32Array, indices: Uint32Array, flat: boolean): Float32Array {
  if (!flat) return stood;
  const sizes = { ...splitterDefaults.wayUp, ...splitterDefaults.layWay, stays: splitterDefaults.wayUp };
  return laid(stood, layDown(stood, flatWayUp({ positions: stood, indices }, sizes, splitterDefaults.flatWay).down));
}

/** A part that was turned, made larger or set down: its solid places go along. */
export const withPlaces = (was: SheetPart, now: SheetPart): SheetPart => (was.part.solid?.length ? { ...now, part: { ...now.part, solid: placesNow(was.part.solid, was.part, now.part) } } : now);

/** What was made to hold it as it lies would hold nothing on another side: such a part is not turned. */
export const canTurn = ({ part }: SheetPart): boolean => !part.beside && !part.foot && !part.post;
/** Turned so that it stands while it prints, or with the side `on` to the plate, with what is printed with it; or as it was. Null: it cannot be turned, or no way is better. */
export function turnedAway(p: SheetPart, on: boolean | Vec3): SheetPart | null {
  const { was, ...rest } = p, { part } = p, put = (positions: ArrayLike<number>, others: readonly ArrayLike<number>[]): SheetPart['part'] => ({ ...part, positions, ...(part.with && { with: part.with.map((w, i) => ({ ...w, mesh: { ...w.mesh, positions: others[i]! } })) }) }), painted = p.support && { support: { ...p.support, turned: true as const } };
  // From the points of its file where it has them, as its size may have been changed since.
  if (!on) return was ? { ...rest, ...painted, part: p.stood ? put(turnedTo(p.stood, part.indices as Uint32Array, p.flat), was.with) : put(was.positions, was.with) } : null;
  if (!canTurn(p)) return null;
  const at = Float32Array.from(part.positions), down = on === true ? saferWay({ positions: at, indices: Uint32Array.from(part.indices), ...(part.hidden && { hidden: part.hidden }) }) : on;
  if (!down) return null;
  const lies = layDown(at, down), others = (part.with ?? []).map((w) => w.mesh.positions);
  return { ...rest, ...painted, was: was ?? { positions: part.positions, with: others }, part: put(laid(at, lies), others.map((q) => laid(Float32Array.from(q), lies))) };
}

/** The colours of the triangles, the one with the most area first; with too many, only the main one. */
function coloursIn(rgb: Uint8Array, areas: Float64Array): { hexes: string[]; paint: Uint8Array | null; many: boolean } {
  const n = areas.length, of = (t: number): number => (rgb[3 * t]! << 16) | (rgb[3 * t + 1]! << 8) | rgb[3 * t + 2]!, share = new Map<number, number>();
  for (let t = 0; t < n; t++) share.set(of(t), (share.get(of(t)) ?? 0) + areas[t]!);
  if (share.size <= sheetDefaults.colours) {
    const list = [...share].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c), at = new Map(list.map((c, i) => [c, i + 1]));
    return { hexes: list.map(hexOf), paint: list.length > 1 ? Uint8Array.from({ length: n }, (_, t) => at.get(of(t))!) : null, many: false };
  }
  // Shades that differ little count together, and their mean is the colour.
  const near = new Map<number, [area: number, r: number, g: number, b: number]>();
  for (const [c, area] of share) { const k = c & 0xe0e0e0, m = near.get(k) ?? [0, 0, 0, 0]; near.set(k, [m[0] + area, m[1] + area * (c >> 16), m[2] + area * ((c >> 8) & 255), m[3] + area * (c & 255)]); }
  const [area, ...sum] = [...near.values()].reduce((a, b) => (b[0] > a[0] ? b : a)), [r, g, b] = sum.map((v) => Math.round(v / (area || 1))) as [number, number, number];
  return { hexes: [hexOf((r << 16) | (g << 8) | b)], paint: null, many: true };
}

/** A file for the slicer holds the solid plastic round threads as helper shapes, which do not come along. */
export const ringsIn = (shapes: readonly Shape[]): boolean => shapes.some((s) => isHelper(s) && s.name === SOLID_NAME);

/** `unit`: what one unit of the file is, mm. `asIs`: the parts lie as in the file, such as in a project that somebody arranged. */
export function partsOfShapes(shapes: readonly Shape[], unit: number, asIs: boolean, slicer?: SlicerSettings | null, solid: readonly SolidPlace[] = []): SheetPart[] {
  const places = solid.map((s) => ({ ...s, at: s.at.map((v) => v * unit) as SolidPlace['at'], holeMm: s.holeMm * unit, wideMm: s.wideMm * unit, depthMm: s.depthMm === null ? null : s.depthMm * unit }));
  const spools = slicer?.project.get('filament_colour'), spool = (slot: number | undefined): string => { const c = Array.isArray(spools) ? spools[(slot ?? 1) - 1] : undefined; return typeof c === 'string' && /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7).toUpperCase() : sheetDefaults.noColour; };
  const plates = new Map(slicer?.plates.flatMap((p, k) => p.items.map((i) => [`${i.object} ${i.instance}`, k + 1] as const)) ?? []);
  const objects = new Map<string, Shape[]>(), out: SheetPart[] = [];
  shapes.forEach((s, i) => { if (!s.indices.length || isHelper(s) || s.from?.printable === false) return; const key = s.from ? `item ${s.from.item}` : `shape ${i}`; objects.set(key, [...(objects.get(key) ?? []), s]); });
  for (const list of objects.values()) {
    // Volumes that touch are one thing; those that stand by themselves are parts of their own.
    const boxes = list.map((s) => boxOf(s.positions)), group = list.map((_, i) => i), top = (i: number): number => { while (group[i] !== i) i = group[i]!; return i; };
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) if ([0, 1, 2].every((a) => boxes[i]!.lo[a]! <= boxes[k]!.hi[a]! + sheetDefaults.touchMm && boxes[k]!.lo[a]! <= boxes[i]!.hi[a]! + sheetDefaults.touchMm)) group[top(k)] = top(i);
    for (const root of new Set(list.map((_, i) => top(i)))) {
      const of = list.filter((_, i) => top(i) === root), first = of.reduce((a, b) => (b.indices.length > a.indices.length ? b : a)), points = of.reduce((n, s) => n + s.positions.length, 0), corners = of.reduce((n, s) => n + s.indices.length, 0);
      const positions = new Float32Array(points), indices = new Uint32Array(corners), rgb = new Uint8Array(corners), drawn = new Map<number, string>();
      let p = 0, x = 0;
      for (const s of of) {
        for (let i = 0; i < s.positions.length; i++) positions[p + i] = s.positions[i]! * unit;
        for (let i = 0; i < s.indices.length; i++) indices[x + i] = s.indices[i]! + p / 3;
        for (const [t, m] of s.from?.marks?.support ?? []) drawn.set(x / 3 + t, m);
        if (s.rgb) rgb.set(s.rgb, x); else { const c = parseInt(spool(s.from?.slot).slice(1), 16); for (let i = 0; i < s.indices.length; i += 3) { rgb[x + i] = c >> 16; rgb[x + i + 1] = (c >> 8) & 255; rgb[x + i + 2] = c & 255; } }
        p += s.positions.length; x += s.indices.length;
      }
      // An STL gives every triangle corners of its own.
      const mesh = connect({ positions, indices }), n = mesh.indices.length / 3, areas = new Float64Array(n), colours = new Uint8Array(3 * n), q = mesh.positions, v = mesh.indices;
      if (!n) continue;
      for (let t = 0; t < n; t++) {
        const [a, b, c] = [3 * v[3 * t]!, 3 * v[3 * t + 1]!, 3 * v[3 * t + 2]!], u = [0, 1, 2].map((k) => q[b + k]! - q[a + k]!), w = [0, 1, 2].map((k) => q[c + k]! - q[a + k]!);
        areas[t] = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
        for (let k = 0; k < 3; k++) colours[3 * t + k] = rgb[3 * mesh.source[t]! + k]!;
      }
      const { hexes, paint, many } = coloursIn(colours, areas), stood = stoodOn(Float32Array.from(q)), corner = Uint32Array.from(v), from = first.from, plate = from && plates.get(`${from.object} ${from.copy}`);
      const name = first.name.replace(/\.(stl|obj|glb|3mf)$/i, '');
      const lies = turnedTo(stood, corner, !asIs), here = placesNow(placesOn(places, mesh), mesh, { positions: lies }), file = from && slicer && howInFile(slicer, from.object, from.part, { positions: lies, indices: corner });
      const marks = file?.support && drawn.size ? new Map(Array.from(mesh.source, (t, k) => [k, drawn.get(t)] as const).filter((m): m is [number, string] => m[1] !== undefined)) : null;
      out.push({ name, part: { name, filament: 1, positions: lies, indices: corner, ...(paint && { paint }), ...(here.length && { solid: here }) }, hexes, flat: !asIs, stood, ...(plate && { plate }), ...(file && { file: { ...file, ...(marks?.size && { drawn: true as const }) } }), ...(marks?.size && { drawn: marks }), ...(many && { many: true as const }) });
    }
  }
  return out;
}

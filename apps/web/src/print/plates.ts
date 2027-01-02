/** What the Print page draws: plates with their parts as they will lie there. Shown only, never saved: the file is made from the design or the split itself. */
import type { Vec3 } from '@charm-studio/core';
import type { PrintSide } from '@charm-studio/document';
import type { MeshData } from '@charm-studio/kernel/browser';
import type { PartPlaces, PartShape } from '@charm-studio/render';
import { pieceSpot, type CareSaid, type DrawnTines, type FitSaid, type PartPlace, type Slopes, type HeadRoom, type Stood, type PieceBlock, type PieceShape, type PostBlock } from '@charm-studio/bambu3mf';
import { splitterDefaults } from '@charm-studio/defaults';
import { shownPart, type BambuDense } from '../export/shownPart';
import type { LookPart } from '../printing/lookFor';

export interface PlatePart { id: string; name: string; shape: PartShape; /** Its colour where the shape has none of its own. */ tint: string; /** From where the shape is to its place, with the middle of the plate at 0, 0. */ at: Vec3; /** 1 for each triangle that is a hidden face of a cut, where that is known. */ hidden?: Uint8Array; /** As in `LookPart`. */ ringMm?: number; /** Of what is printed with a part: as in `PostBlock`. */ holds?: number; /** It gets more walls than the rest, unless a number was chosen. */ thin?: boolean; /** Its outer wall prints between two inner ones. */ between?: boolean; /** Its layers, as the list of heights of its object (`shapeLayers.ts`); without: even ones. */ layers?: string; /** Where it follows its shape: how that slopes. */ slopes?: Slopes; /** Shown in these colors instead of its own. */ places?: PartPlaces; /** Where its filling is denser, and how full it is elsewhere, %. */ dense?: BambuDense[]; full?: number; /** Its hidden edge on the plate, where that is set back. */ fit?: FitSaid; /** What its weak places get. */ care?: CareSaid; /** The tines of the fins it stands on. */ tines?: DrawnTines }
/** A purge piece beside its part. `shape`: where it stands, with the middle of the plate at 0, 0. */
export interface ShownPiece extends Omit<PlatePart, 'hidden'>, Pick<PieceBlock, 'zones' | 'from' | 'size' | 'changes'> { /** What it became. */ piece: PieceShape; /** Its front left corner on the plate. */ corner: [number, number]; grams: number; /** Put there by hand. */ moved: boolean }
/** `id`, `name`: of its part. `hexes`: the colour of each filament. */
export function shownPiece(b: PieceBlock, id: string, name: string, hexes: readonly string[], moved: boolean): ShownPiece {
  const { shape, tint } = shownPart({ positions: b.positions, indices: b.indices, paint: b.paint, filament: b.paint[0] ?? 1 }, hexes);
  return { id, name, shape, tint, at: [0, 0, 0], zones: b.zones, from: b.from, size: b.size, piece: b.shape, changes: b.changes, corner: b.at, grams: (b.mm3 / 1000) * splitterDefaults.purge.gramsPerCm3, moved };
}
/** A thin post beside its part, which is drawn like it. */
export function shownPost(b: PostBlock, id: string, name: string, hexes: readonly string[]): PlatePart {
  const { shape, tint } = shownPart({ positions: b.positions, indices: b.indices, paint: b.paint, filament: b.paint[0] ?? 1 }, hexes);
  return { id, name, shape, tint, at: [0, 0, 0], ...(b.holds && { holds: b.holds }) };
}
/** Where a piece goes that is dragged to `to`: on the plate, and where it is still printed first after every change. */
export function pieceTo({ zones, size }: Pick<ShownPiece, 'zones' | 'size'>, [x, y]: readonly [number, number], { widthMm, depthMm }: Pick<PlatesShown, 'widthMm' | 'depthMm'>): [number, number] {
  const on = (v: number, room: number, own: number): number => Math.max(-room / 2, Math.min(v, room / 2 - own));
  return pieceSpot([on(x, widthMm, size[0]), on(y, depthMm, size[1])], zones);
}
export interface PrintPlate { key: string; /** On another printer than the rest: the size of its plate. */ size?: { widthMm: number; depthMm: number; /** As in `PlatesShown`. */ room?: HeadRoom }; /** Its number in the file, counted from 1; `side`: which file, where stamps and cutters are apart; `file`: which, where each printer has its own. */ plate: number; side?: PrintSide; file?: number; name: string; parts: PlatePart[]; /** One after another: its objects as they are printed, each with the ids of its parts. */ objects?: (Stood & { ids: string[] })[]; /** How many filaments it is printed with. */ filaments: number; /** Their colours. */ colours?: readonly string[]; /** What it takes, worked out here. */ takes?: PlateTakes; /** Their numbers in the file, counted from 1. */ uses?: readonly number[]; /** The one from the roll outside. */ outside?: number | null; /** The purge pieces beside its parts. */ /** The thin posts beside them. */ posts?: PlatePart[]; /** The joined feet round them. */ feet?: PlatePart[]; pieces?: ShownPiece[] }
/** What a plate takes. `about`: worked out here, not by the slicer. */
export interface PlateTakes { seconds: number; grams: number; about: boolean }
export interface PlatesShown { widthMm: number; depthMm: number; plates: PrintPlate[]; /** Room for the print head between parts that are printed one after another, mm. */ headMm?: number; /** The same with the room under the rod and the lid. */ room?: HeadRoom }
/** Where a part is on its plate, as `Stay` in packages/bambu3mf is told it. Its shape is already turned. */
export function spotNow({ mid, by, spin = 0, shape: { positions: p } }: PartPlace & { shape: Pick<PartShape, 'positions'> }): { x: number; y: number; spin: number } {
  if (mid) return { x: mid[0], y: mid[1], spin };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < p.length; k += 3) { const x = p[k]!, y = p[k + 1]!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x: (x0 + x1) / 2 + by[0], y: (y0 + y1) / 2 + by[1], spin };
}
/** The parts of a plate for `lookFor`, from its front left corner. */
export const lookParts = ({ parts, feet }: Pick<PrintPlate, 'parts' | 'feet'>, { widthMm, depthMm }: Pick<PlatesShown, 'widthMm' | 'depthMm'>): LookPart[] =>
  parts.map(({ id, name, shape, at, hidden, ringMm, layers, tines }) => { const own = feet?.find((f) => f.id === id); return { id, name, positions: shape.positions, indices: shape.indices, by: [at[0] + widthMm / 2, at[1] + depthMm / 2, at[2]], ...(hidden && { hidden }), ...(ringMm && { ringMm }), ...(layers && { layers }), ...(tines && { tines }), ...(own && { own: { positions: own.shape.positions, indices: own.shape.indices, ...(own.holds && { holds: own.holds }), by: [own.at[0] + widthMm / 2, own.at[1] + depthMm / 2, own.at[2]] } }) }; });

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) || 0) as [number, number, number];

/** A plate from above, `w` pixels wide: each part in its colours, the higher one in front. */
export function plateFromAbove(parts: readonly Pick<PlatePart, 'shape' | 'tint' | 'at'>[], widthMm: number, depthMm: number, w: number): { w: number; h: number; pixels: Uint8ClampedArray<ArrayBuffer> } {
  const h = Math.max(1, Math.round((w * depthMm) / widthMm)), k = w / widthMm, pixels = new Uint8ClampedArray(4 * w * h), top = new Float32Array(w * h).fill(-Infinity);
  for (const { shape: { positions: p, indices: x, colours }, tint, at } of parts) {
    const own = rgb(tint);
    for (let t = 0; t < x.length; t += 3) {
      const i = 3 * x[t]!, j = 3 * x[t + 1]!, l = 3 * x[t + 2]!;
      const ax = (p[i]! + at[0]) * k + w / 2, ay = h / 2 - (p[i + 1]! + at[1]) * k, bx = (p[j]! + at[0]) * k + w / 2, by = h / 2 - (p[j + 1]! + at[1]) * k, cx = (p[l]! + at[0]) * k + w / 2, cy = h / 2 - (p[l + 1]! + at[1]) * k;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      // What looks down is hidden from above; one that stands upright is a line.
      if (!(area < 0)) continue;
      const z = Math.max(p[i + 2]!, p[j + 2]!, p[l + 2]!) + at[2];
      const ux = p[j]! - p[i]!, uy = p[j + 1]! - p[i + 1]!, uz = p[j + 2]! - p[i + 2]!, vx = p[l]! - p[i]!, vy = p[l + 1]! - p[i + 1]!, vz = p[l + 2]! - p[i + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, lit = 0.55 + (0.45 * Math.max(0, -0.3 * nx + 0.3 * ny + 0.9 * nz)) / (Math.hypot(nx, ny, nz) || 1);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      // One that is smaller than a pixel still counts there.
      const tiny = x0 === x1 && y0 === y1;
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const qx = px + 0.5, qy = py + 0.5, o = py * w + px;
        if (z <= top[o]! || (!tiny && ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay) > 0 || (cx - bx) * (qy - by) - (qx - bx) * (cy - by) > 0 || (ax - cx) * (qy - cy) - (qx - cx) * (ay - cy) > 0))) continue;
        top[o] = z;
        for (let a = 0; a < 3; a++) pixels[4 * o + a] = lit * (colours ? colours[i + a]! : own[a]!);
        pixels[4 * o + 3] = 255;
      }
    }
  }
  return { w, h, pixels };
}

/** Room on a plate from above: its middle, with the middle of the plate at 0, 0, and its size, mm. */
export interface Spot { x: number; y: number; w: number; d: number }
export function spotOf({ shape: { positions: p }, at }: Pick<PlatePart, 'shape' | 'at'>): Spot {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const x = p[i]!, y = p[i + 1]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 > x0 && y1 > y0 ? { x: (x0 + x1) / 2 + at[0], y: (y0 + y1) / 2 + at[1], w: x1 - x0, d: y1 - y0 } : { x: at[0], y: at[1], w: 1, d: 1 };
}
/** How much round the middle of every plate is seen, mm, so that all pictures have one scale and nothing is left out. */
export function acrossAll({ widthMm, depthMm, plates }: PlatesShown, { least, rimMm }: { least: number; rimMm: number }): number {
  const whole = Math.max(...plates.map((p) => Math.max(p.size?.widthMm ?? widthMm, p.size?.depthMm ?? depthMm)), 1), far = plates.flatMap((p) => [...p.parts, ...p.pieces ?? [], ...p.posts ?? [], ...p.feet ?? []].map(spotOf)).reduce((m, s) => Math.max(m, Math.abs(s.x) + s.w / 2, Math.abs(s.y) + s.d / 2), 0);
  return Math.min(whole, Math.max(least * whole, 2 * (far + rimMm)));
}

const placed = new WeakMap<MeshData, { at: string; shape: PartShape }>();
/** The shape where the part stands in the design. */
export function worldShape(mesh: MeshData, m: ArrayLike<number>): PartShape {
  const at = Array.from(m).join(), known = placed.get(mesh);
  if (known?.at === at) return known.shape;
  const move = (from: Float32Array, by: 0 | 1): Float32Array => {
    const to = new Float32Array(from.length);
    for (let i = 0; i < from.length; i += 3) for (let a = 0; a < 3; a++) to[i + a] = m[a]! * from[i]! + m[4 + a]! * from[i + 1]! + m[8 + a]! * from[i + 2]! + by * m[12 + a]!;
    return to;
  };
  // A mirrored part turns its triangles inside out.
  const det = m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) + m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!), x = mesh.indices;
  const indices = det < 0 ? x.map((_, i) => x[i - (i % 3) + 2 - (i % 3)]!) : x;
  const shape = { positions: move(mesh.positions, 1), normals: move(mesh.normals, 0), indices, ...(mesh.colours && { colours: mesh.colours }), cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } };
  placed.set(mesh, { at, shape });
  return shape;
}

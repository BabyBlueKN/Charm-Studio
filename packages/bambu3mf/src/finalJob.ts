/**
 * A part as it really comes off the printer: with its support, foot, brim, post and purge piece. The room on the plate, the room for the print head and the prime tower, the list of
 * layers, the check of the plate, the picture and the file all ask here, so that none of them forgets a piece (found by the review of 27 December 2026).
 */
import type { PartFootprint } from '@charm-studio/catalog';
import { boundsOf } from './hold';
import type { OrderPart } from './order';
import { thickAt } from './shapeLayers';
import type { Config, Mesh, PartInput } from './writer';

type Solid = Pick<Mesh, 'positions' | 'indices'>;
/** Is it printed, or does it only say something about the space it fills? */
export const isPrinted = (e: Pick<PartInput, 'kind'>): boolean => !e.kind || e.kind === 'normal_part';
/** Everything that is printed with a part, the part first, as they lie. */
export const printedWith = (p: Pick<OrderPart, 'positions' | 'indices' | 'beside' | 'with' | 'foot' | 'post'>): [Solid, ...Solid[]] =>
  [p, ...(p.beside ? [p.beside] : []), ...[...(p.with ?? []), ...(p.foot ? [p.foot.part] : []), ...(p.post?.parts ?? [])].filter(isPrinted).map((e) => e.mesh)];
/** The room it takes, with its brim, and the brim of its post. */
export function finalBox(id: string, p: Parameters<typeof printedWith>[0], brimMm: number, extruders: number[]): PartFootprint {
  const { lo, hi } = boundsOf(printedWith(p));
  return { id, min: [lo[0]! - brimMm, lo[1]! - brimMm, lo[2]!], max: [hi[0]! + brimMm, hi[1]! + brimMm, hi[2]!], extruders };
}
/** The top of the last layer that a part of this height gets. `layers`: one height for all, or the top of each. */
export const lastTop = (layers: number | readonly number[], heightMm: number): number => (typeof layers === 'number' ? Number((Math.max(1, Math.floor(heightMm / layers + 0.5)) * layers).toFixed(6)) : layers.at(-1) ?? 0);
/** The highest its last layer can be. The slicer lays the layers of a list a little otherwise than we do, and ends with any that is at least half in the object. */
export const highestTop = (layers: number | readonly number[], heightMm: number): number => (typeof layers === 'number' ? Math.max(heightMm, lastTop(layers, heightMm)) : Math.max(lastTop(layers, heightMm), heightMm + ((layers.at(-1) ?? 0) - (layers.at(-2) ?? 0)) / 2));
/** A list of layers for something as tall as this: a post or a purge piece ends with a layer, which may be a little above the part. */
export function endAt(profile: string, heightMm: number): string {
  const list = profile.split(';').map(Number), end = Number(heightMm.toFixed(6));
  return list.at(-2)! < end - 1e-9 ? [...list, end, list.at(-1)!].join(';') : profile;
}
/** The same list over a first layer of another thickness, and as it was above it: Bambu Studio also drops a list that begins with another first layer than the file has. */
export function startAt(profile: string, firstMm: number): string {
  const list = profile.split(';').map(Number), was = list[1]!, first = Number(firstMm.toFixed(6));
  if (!(first > 0) || Math.abs(was - first) < 1e-9 || !(list.at(-2)! > first)) return profile;
  const above = list.flatMap((z, i) => (i % 2 === 0 && i > 0 && z > first && z > was ? [z, list[i + 1]!] : []));
  // Right above it: from a thicker old first layer on what came next to that one, where a height told twice is a step and the last one counts.
  const next = list.filter((_, i) => i % 2 === 1 && Math.abs(list[i - 1]! - was) < 1e-9).at(-1)!, thick = first > was ? thickAt(list, first) : next;
  return [0, first, first, first, first, Number(thick.toFixed(4)), ...above].join(';');
}
/** Whether Bambu Studio takes such a list: it rises, no layer is without thickness, and it ends where the object ends, to 0.001 mm (measured with 02.09.02, tools/bambu/layer-lists.ts). Else it would lay the layers as it likes. */
export function fitsHeight(profile: string, heightMm: number): boolean {
  const list = profile.split(';').map(Number);
  return list.length >= 4 && list.length % 2 === 0 && list.every(Number.isFinite) && list.every((v, i) => (i % 2 ? v > 0 : i === 0 ? v === 0 : v >= list[i - 2]!)) && Math.abs(list.at(-2)! - heightMm) < 1e-4;
}
/** How far its brim goes out, as far as its settings say so: with "auto" the slicer decides, and only where it is needed. */
export function brimOfSettings(...from: readonly (Config | Readonly<Record<string, unknown>> | undefined)[]): number {
  const of = (k: string): string => String(from.find((s) => s?.[k] !== undefined)?.[k] ?? '');
  return /^outer/.test(of('brim_type')) ? (Number.parseFloat(of('brim_width')) || 0) + (Number.parseFloat(of('brim_object_gap')) || 0) : 0;
}

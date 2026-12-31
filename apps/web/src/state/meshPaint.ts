import { mergeVendors, nearestSpools, plainSpools, slotFor, type FilamentProduct } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { newId } from '@charm-studio/core';
import type { FilamentSlot, MeshNode, Project } from '@charm-studio/document';
import { paletteOf } from '@charm-studio/mesh';
import type { OwnedFilament } from '../printing/ownedFilaments';
import type { Shape } from './read3mf';

export function matcher(products: FilamentProduct[], owned: OwnedFilament[]) {
  const all = plainSpools(products);
  const have = new Set(owned.map(o => o.productId + '/' + o.colour));
  const mine = all.filter(s => have.has(s.productId + '/' + s.colour));
  // PLA stands first (owner, 2026-12-24): one's own, then any. Another material only where it is near and no PLA is.
  const pla = (list: typeof all) => list.filter((s) => s.type === 'PLA');
  const order = [pla(mine), pla(all), mine, all];
  return (hex: string) => {
    const near = order.map((list) => nearestSpools(hex, list, 1)[0]);
    const { spool } = near.find((m) => m && m.distance <= splitterDefaults.filaments.close) ?? near[1] ?? near[3]!;
    const product = products.find(f => f.id === spool.productId)!;
    return slotFor(product, product.colours.find(c => c.name === spool.colour)!);
  };
}

// One area-weighted palette for the file, even when several parts share the same colours.
export function groupPaint(shapes: Shape[]) {
  if (shapes.length === 1) return paletteOf(shapes[0]!, shapes[0]!.rgb!, 16);
  const positions = new Float32Array(shapes.reduce((n,s) => n+s.positions.length,0));
  const indices = new Uint32Array(shapes.reduce((n,s) => n+s.indices.length,0));
  const rgb = new Uint8Array(indices.length);
  let v = 0, i = 0;
  for (const s of shapes) {
    positions.set(s.positions,v);
    rgb.set(s.rgb!,i);
    for (const index of s.indices) indices[i++] = v/3 + index;
    v += s.positions.length;
  }
  return paletteOf({positions,indices},rgb,16);
}

async function matcherOfAll(owned: OwnedFilament[]): Promise<ReturnType<typeof matcher>> {
  const [{ bambuCatalog }, { vendorData }] = await Promise.all([import('@charm-studio/catalog/bambu'), import('@charm-studio/catalog/vendors')]);
  return matcher(mergeVendors(bambuCatalog, vendorData).filaments, owned);
}

/** Filaments chosen in the 3D Splitter, with the colour each shows. */
export interface Chosen { hexes: string[]; slots: (Omit<FilamentSlot, 'id'> | null)[] }
/** Parts whose triangles say which filament they have: just these, and two of one colour stay two. Only a colour that was given none is matched. Null when that cannot be told: more than 16 of them. */
export async function paintAs(project: Project, bodies: readonly { of?: Uint8Array }[], shapes: readonly Shape[], { hexes, slots }: Chosen, owned: OwnedFilament[]): Promise<Map<Shape, MeshNode['paint']> | null> {
  const used = [...new Set(bodies.flatMap((b) => [...new Set(b.of)]))].sort((a, b) => a - b);
  if (used.length > 16 || !bodies.every((b) => b.of)) return null;
  const match = used.some((f) => !slots[f]) ? await matcherOfAll(owned) : null;
  const have = project.printing.filaments, ids = new Map(used.map((f) => {
    const s = slots[f] ?? match!(hexes[f]!);
    let slot = have.find((h) => h.productId === s.productId && h.name === s.name && h.colourName === s.colourName);
    if (!slot) have.push(slot = { ...s, id: newId('f') });
    return [f, { filamentId: slot.id, ...(!slots[f] && { near: slot.hex }) }] as const;
  }));
  return new Map(shapes.map((shape, i) => {
    const of = bodies[i]!.of!, count = new Map<number, number>();
    for (const f of of) count.set(f, (count.get(f) ?? 0) + 1);
    // The one with most triangles first, as the part itself is in that one.
    const list = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([f]) => f), digit = new Map(list.map((f, k) => [f, '0123456789abcdef'.charCodeAt(k)]));
    return [shape, { of: new TextDecoder().decode(Uint8Array.from(of, (f) => digit.get(f)!)), colours: list.map((f) => ({ hex: hexes[f]!.toLowerCase(), ...ids.get(f)! })) }];
  }));
}

export async function matchPaint(project: Project, shapes: Shape[], owned: OwnedFilament[]) {
  const painted = shapes.filter(s => s.rgb);
  const result = new Map<Shape, MeshNode['paint']>();
  if (!painted.length) return result;
  const { of, colours } = groupPaint(painted);
  if (!colours.length) return result;
  const match = await matcherOfAll(owned);
  const slots = project.printing.filaments;
  const palette = colours.map(({rgb}) => {
    const hex = '#' + rgb.map(v => v.toString(16).padStart(2,'0')).join('');
    const f = match(hex);
    let slot = slots.find(s => s.productId === f.productId && s.colourName === f.colourName);
    if (!slot) slots.push(slot = { ...f, id: newId('f') });
    return { hex, filamentId: slot.id, near: slot.hex };
  });
  let start = 0;
  for (const shape of painted) {
    const local = of.subarray(start, start + shape.indices.length/3);
    start += local.length;
    const used = new Set(local);
    const list = palette.filter((_,i) => used.has(i));
    const digits = palette.map(c => '0123456789abcdef'.charCodeAt(list.indexOf(c)));
    const bytes = new Uint8Array(local.length);
    for (let i = 0; i < local.length; i++) bytes[i] = digits[local[i]!]!;
    result.set(shape, { of: new TextDecoder().decode(bytes), colours: list.map(c => ({ ...c })) });
  }
  return result;
}

/** The choices of the Print page for a design: what they are now, and what they change in it. The same settings as in the older windows. */
import { filamentById, findSpool, nearestSpools, slotFor, type BambuCatalog, type FilamentColour, type FilamentProduct } from '@charm-studio/catalog';
import { commands, hasFixedPrintPart, type FilamentSlot, type NodeId, type PartSupport, type Project, type SceneNode, type StrategyKind } from '@charm-studio/document';
import { nearness } from '../printing/spools';
import type { OwnedFilament } from '../printing/ownedFilaments';
import { slotOf } from '../printing/printing';
import { docStore } from '../state/app';
import type { ColourLine } from './parts';

export const printedNodes = (p: Project): SceneNode[] => p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible && n.role === 'solid');

// ---------------------------------------------------------------- quality

/** The print strategies of the 3D Editor ("Optimise") in the words of this page. */
export const DESIGN_QUALITIES: readonly { id: StrategyKind; name: string; text: string; wide?: boolean }[] = [
  { id: 'max-speed', name: 'Fast', text: 'Thick layers, you see them more' },
  { id: 'balanced', name: 'Balanced', text: 'Good for most things' },
  { id: 'max-detail', name: 'Fine', text: 'Thin layers, takes much longer' },
  { id: 'intelligent', name: 'Fine only where it matters', text: 'Fine layers for raised detail, fast ones for the rest', wide: true },
];
export const OWN_QUALITY = { id: 'custom' as const, name: 'Your own layer heights', text: 'As set in the 3D Editor', wide: true };

// ---------------------------------------------------------------- support

/** The support of the parts that can have one: what all of them have, or `mixed`. Null: no part can. */
export function supportOf(p: Project): PartSupport | 'mixed' | null {
  const all = [...new Set(printedNodes(p).filter((n) => !hasFixedPrintPart(p, n.id)).map((n) => n.support ?? 'off'))];
  return all.length ? (all.length > 1 ? 'mixed' : all[0]!) : null;
}
/** One step to undo. */
export const setSupportOfAll = (support: PartSupport): void => docStore.oneStep(() => {
  for (const n of printedNodes(docStore.project)) commands.setSupport(docStore, n.id, support);
});

// ---------------------------------------------------------------- colours

export interface DesignColour extends ColourLine { /** The parts, and the colour of a painted one. */ on: { ids: NodeId[]; ink?: number }[] }
const KIND: Partial<Record<SceneNode['kind'], string>> = { stamp: 'Stamp', cutter: 'Cookie cutter', handle: 'Handle', lockPart: 'Lock part' };
const names = (all: readonly string[]): string => { const l = [...new Set(all)]; return l.length > 2 ? `${l[0]} and ${l.length - 1} more` : l.join(' and '); };

/** One row for each filament, and in a cookie set for each kind of part. `none`: what the file is made for where nothing is chosen. */
export function designColours(p: Project, catalog: BambuCatalog | null, owned: readonly OwnedFilament[], none: Pick<FilamentSlot, 'name' | 'colourName' | 'hex' | 'productId'> | null): DesignColour[] {
  const rows = new Map<string, { slot: FilamentSlot | null; hex: string | null; where: string[]; kind: string | null; on: DesignColour['on'] }>();
  const add = (key: string, slot: FilamentSlot | null, hex: string | null, n: SceneNode, ink?: number): void => {
    const kind = KIND[n.kind] ?? null, row = rows.get(key) ?? { slot, hex, where: [], kind, on: [] };
    row.where.push(n.name);
    // Colours of a part are chosen one by one, whole parts together.
    if (ink !== undefined) row.on.push({ ids: [n.id], ink });
    else if (row.on[0]) row.on[0].ids.push(n.id);
    else row.on.push({ ids: [n.id] });
    rows.set(key, row);
  };
  for (const n of printedNodes(p)) {
    if (n.kind === 'mesh' && n.paint) n.paint.colours.forEach((c, i) => add(`${c.filamentId} ${c.hex}`, p.printing.filaments.find((f) => f.id === c.filamentId) ?? null, c.hex, n, i));
    else { const slot = slotOf(p, n.id); add(`${slot?.id} ${KIND[n.kind] ?? ''}`, slot, null, n); }
  }
  return [...rows].map(([key, r]) => {
    const slot = r.slot ?? none, has = !slot?.productId || !owned.length ? null : owned.some((o) => o.productId === slot.productId && o.colour === slot.colourName);
    const type = slot?.productId && catalog ? filamentById(catalog, slot.productId)?.type : undefined;
    // Another material needs other settings, so only the same one counts as near.
    const best = has === false && catalog ? nearestSpools(slot!.hex, owned.flatMap((o) => findSpool(catalog.filaments, o.productId, o.colour) ?? []).filter((s) => s.type === type), 1)[0] : undefined;
    return {
      key, on: r.on, hex: r.hex, where: r.kind ? (r.where.length > 1 ? `${r.kind}s` : r.kind) : names(r.where),
      now: slot && { name: slot.name, colour: slot.colourName, hex: slot.hex, productId: slot.productId }, have: has, near: best ? { spool: best.spool, words: nearness(best.distance) } : null,
    };
  });
}
/** One step to undo. */
export const printWith = (on: DesignColour['on'], f: FilamentProduct, c: FilamentColour): void => docStore.oneStep(() => {
  const whole = on.flatMap((o) => (o.ink === undefined ? o.ids : []));
  if (whole.length) commands.printWith(docStore, whole, slotFor(f, c));
  for (const { ids, ink } of on) if (ink !== undefined) commands.printWith(docStore, ids, slotFor(f, c), ink);
});

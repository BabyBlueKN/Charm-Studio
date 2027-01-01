/** The choices of the Print page for a design: what they are now, and what they change in it. The same settings as in the older windows. */
import { filamentById, findSpool, nearestSpools, slotFor, type BambuCatalog, type FilamentColour, type FilamentProduct } from '@charm-studio/catalog';
import { NO_CHANGES, type OwnChanges, type OwnKey, type OwnValues } from '@charm-studio/printopt';
import { commands, hasFixedPrintPart, type FilamentSlot, type NodeId, type PartSupport, type Project, type SceneNode, type StrategyKind } from '@charm-studio/document';
import { nearness } from '../printing/spools';
import type { OwnedFilament } from '../printing/ownedList';
import { spoolOfSlot } from '../inventory/known';
import { slotOf } from '../printing/printing';
import { changeOwn, designSubject, fixedIds, setOwn } from '../printing/ownPrint';
import { BALANCED } from '../split/plates';
import { docStore } from '../state/app';
import type { ColourLine } from './parts';
import { EDITOR_NAME } from '../state/uiMode';

export const printedNodes = (p: Project): SceneNode[] => p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible && n.role === 'solid');

// ---------------------------------------------------------------- quality

/** The print strategies of the 3D Editor ("Optimise") in the words of this page. */
export const DESIGN_QUALITIES: readonly { id: StrategyKind; name: string; text: string; wide?: boolean }[] = [
  { id: 'max-speed', name: 'Fast', text: 'Thick layers, you see them' },
  { id: 'balanced', name: 'Balanced', text: 'Good for most things' },
  { id: 'max-detail', name: 'Fine', text: 'Takes much longer' },
  { id: 'intelligent', name: 'Fine only where it matters', text: 'Fine for raised detail', wide: true },
];
/** Those of the parts of a figure. */
export const FIGURE_QUALITIES: typeof DESIGN_QUALITIES = [{ id: 'quick', name: 'Fast', text: 'Thick layers, light inside' }, { id: BALANCED, name: 'Balanced', text: 'Good for most things' }, { id: 'max-detail', name: 'Fine', text: 'Takes much longer' }];
export const OWN_QUALITY = { id: 'custom' as const, name: 'Your own layer heights', text: `As set in ${EDITOR_NAME}`, wide: true };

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

// ---------------------------------------------------------------- settings that a part of a design has a place for

type Extras = Parameters<typeof commands.setPrintExtras>[2];
/** Brim, seam and smoothing live in the part, by names of their own; the other settings in this browser (`ownPrint.ts`). */
const IN_PART: Partial<Record<OwnKey, { field: keyof Extras; names: Readonly<Record<string, string>> }>> = {
  brim_type: { field: 'brim', names: { no_brim: 'none', outer_only: 'full' } },
  seam_position: { field: 'seam', names: { back: 'back', nearest: 'nearest', random: 'random' } },
  ironing_type: { field: 'ironing', names: { 'no ironing': 'off', topmost: 'topmost', top: 'top' } },
};
const inPart = (n: SceneNode, k: OwnKey): string | null => { const p = IN_PART[k]!, v = n[p.field] === 'ears' ? 'none' : n[p.field]; return v ? Object.keys(p.names).find((s) => p.names[s] === v) ?? null : null; };
/** The parts that these settings are for: not handles and locks, which keep their own. */
export const settableNodes = (p: Project, fixed = fixedIds(p)): SceneNode[] => printedNodes(p).filter((n) => !fixed.has(n.id));
/** The design without them: what the profile alone would print. Parts of an opened file keep theirs, as they came with it. */
export const withoutExtras = (p: Project): Project => ({ ...p, nodes: Object.fromEntries(Object.entries(p.nodes).map(([id, n]) => { if (!n.brim && !n.seam && !n.ironing) return [id, n]; const { brim: _b, seam: _s, ironing: _i, ...rest } = n; return [id, rest as SceneNode]; })) });
/** The changes of a design, those in its parts too: of all parts where they agree, else of each. */
export function changesOf(p: Project, own: OwnChanges): OwnChanges {
  const nodes = settableNodes(p), all: Partial<Record<OwnKey, string>> = { ...own.all }, parts: Record<string, OwnValues> = { ...own.parts };
  for (const k of Object.keys(IN_PART) as OwnKey[]) {
    const values = nodes.map((n) => inPart(n, k));
    if (values[0] && values.every((v) => v === values[0])) all[k] = values[0];
    else values.forEach((v, i) => { if (v) parts[nodes[i]!.id] = { ...parts[nodes[i]!.id], [k]: v }; });
  }
  return { all, parts };
}
/** One change of a design, for all its parts or for one; null takes it back. One step to undo where it is kept in the parts. */
export function changeDesign(part: string | null, key: OwnKey, value: string | null, inFile: boolean): void {
  const p = docStore.project, kept = inFile ? undefined : IN_PART[key], name = value === null ? null : kept?.names[value];
  if (kept) docStore.oneStep(() => {
    for (const n of settableNodes(p)) if (part === null || n.id === part) commands.setPrintExtras(docStore, n.id, { [kept.field]: name ?? null });
  });
  // What a part has no name for, such as the usual brim where the profile has none.
  changeOwn(designSubject(p), part, key, kept && name !== undefined ? null : value);
}
/** All changes at once: those of a profile of one's own, or none. */
export function setDesignChanges(next: OwnChanges, inFile: boolean): void {
  const p = docStore.project, all: Partial<Record<OwnKey, string>> = { ...next.all }, parts: Record<string, OwnValues> = { ...next.parts };
  if (!inFile) docStore.oneStep(() => {
    for (const n of settableNodes(p)) commands.setPrintExtras(docStore, n.id, Object.fromEntries((Object.keys(IN_PART) as OwnKey[]).map((k) => { const { field, names: to } = IN_PART[k]!, v = next.parts[n.id]?.[k] ?? next.all[k]; return [field, (v !== undefined && to[v]) || null]; })) as Extras);
  });
  if (!inFile) for (const k of Object.keys(IN_PART) as OwnKey[]) {
    const { names: to } = IN_PART[k]!;
    if (all[k] !== undefined && to[all[k]]) delete all[k];
    for (const [id, v] of Object.entries(parts)) if (v[k] !== undefined && to[v[k]]) { const { [k]: _, ...rest } = v; parts[id] = rest; }
  }
  setOwn(designSubject(p), { ...NO_CHANGES, all, parts: Object.fromEntries(Object.entries(parts).filter(([, v]) => Object.keys(v).length)) });
}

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
    const slot = r.slot ?? none, known = spoolOfSlot(catalog, slot), has = !known || !owned.length ? null : owned.some((o) => o.productId === known.productId && o.colour === known.colour);
    const type = known && catalog ? filamentById(catalog, known.productId)?.type : undefined;
    // Another material needs other settings, so only the same one counts as near.
    const best = has === false && catalog ? nearestSpools(slot!.hex, owned.flatMap((o) => findSpool(catalog.filaments, o.productId, o.colour) ?? []).filter((s) => s.type === type), 1)[0] : undefined;
    return {
      key, on: r.on, hex: r.hex, where: r.kind ? (r.where.length > 1 ? `${r.kind}s` : r.kind) : names(r.where),
      now: slot && { name: slot.name, colour: slot.colourName, hex: slot.hex, productId: known?.productId ?? null }, have: has, near: best ? { spool: best.spool, words: nearness(best.distance) } : null,
    };
  });
}
/** One step to undo. */
export const printWith = (on: DesignColour['on'], f: FilamentProduct, c: FilamentColour): void => docStore.oneStep(() => {
  const whole = on.flatMap((o) => (o.ink === undefined ? o.ids : []));
  if (whole.length) commands.printWith(docStore, whole, slotFor(f, c));
  for (const { ids, ink } of on) if (ink !== undefined) commands.printWith(docStore, ids, slotFor(f, c), ink);
});

/** Parts laid out on the plates of a printer, and which printer that is. Only to look at: each part is saved as a file of its own. */
import { create } from 'zustand';
import { plateGeometry, plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import type { Vec3 } from '@charm-studio/core';
import type { StrategyKind } from '@charm-studio/document';
import { modelingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { isUseful, type PieceShape, type UsefulShape } from '@charm-studio/bambu3mf';

export interface PlateSize { name: string; widthMm: number; depthMm: number; heightMm: number }
/** A part on a plate. `x`, `y`: its middle, from the middle of the plate. `quarter`: turned by 90 degrees to fit. */
export interface OnPlate { id: string; plate: number; x: number; y: number; quarter: boolean; fits: boolean }

/** Whether something fits on the plate, flat side down, as it is or turned by 90 degrees. Null when it is too big. */
export function fitsHow([x, y, z]: Vec3, { widthMm, depthMm, heightMm }: PlateSize): 'straight' | 'quarter' | null {
  if (z > heightMm) return null;
  return x <= widthMm && y <= depthMm ? 'straight' : y <= widthMm && x <= depthMm ? 'quarter' : null;
}

/** In rows, the deepest parts first, on as many plates as needed. What is too big for a plate gets one to itself and is marked. */
export function arrange(parts: readonly { id: string; size: Vec3 }[], plate: PlateSize, gapMm: number = splitterDefaults.plates.gapMm): OnPlate[] {
  const out: OnPlate[] = [], rows: { plate: number; y: number; deep: number; used: number }[] = [], full: number[] = [], { widthMm: W, depthMm: D } = plate;
  const list = parts.map(({ id, size }) => {
    const how = fitsHow(size, plate), quarter = how === 'quarter';
    return { id, fits: how !== null, quarter, w: size[quarter ? 1 : 0], d: size[quarter ? 0 : 1] };
  }).sort((a, b) => Number(a.fits) - Number(b.fits) || b.d - a.d || (a.id < b.id ? -1 : 1));
  for (const { id, fits, quarter, w, d } of list) {
    if (!fits) {
      out.push({ id, plate: full.length, x: 0, y: 0, quarter, fits });
      full.push(Infinity);
      continue;
    }
    let row = rows.find((r) => d <= r.deep && r.used + gapMm + w <= W);
    if (!row) {
      let at = full.findIndex((used) => used + gapMm + d <= D);
      if (at < 0) at = full.push(-gapMm) - 1;
      row = { plate: at, y: full[at]! + gapMm, deep: d, used: -gapMm };
      full[at] = row.y + d;
      rows.push(row);
    }
    const x = row.used + gapMm;
    row.used = x + w;
    out.push({ id, plate: row.plate, x: x + w / 2, y: row.y + d / 2, quarter, fits });
  }
  // Each plate's parts go to its middle.
  full.forEach((used, i) => {
    if (used === Infinity) return;
    const wide = Math.max(...rows.filter((r) => r.plate === i).map((r) => r.used));
    for (const o of out) if (o.plate === i) {
      o.x -= wide / 2;
      o.y -= used / 2;
    }
  });
  return out;
}

/* ------------------------------------------------------------------ the printer */

const KEY = 'charm-studio:splitter-printer', ORDER = 'charm-studio:splitter-order', SHAPE = 'charm-studio:purge-shape', TOWER = 'charm-studio:tower-use';
const kept = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage is off in this browser
  }
};
/** The printer the parts are for, by its name in the catalogue. A choice of this browser, not of a model. */
export const useSplitPrinter = create<{ id: string | null }>(() => ({ id: kept(KEY) }));
/** Painted parts are printed all together, layer by layer, each on a plate of its own, or one after another with a purge piece of this size (`bare`: with none). A choice of this browser. */
export type Order = 'layers' | 'plates' | 'bare' | keyof typeof splitterDefaults.purge.sizes;
export const isOrder = (v: string | null): v is Order => v === 'layers' || v === 'plates' || v === 'bare' || (!!v && v in splitterDefaults.purge.sizes);
/** What the purge pieces are, in every design and model. A choice of this browser. */
export const usePieceShape = create<{ shape: PieceShape }>(() => { const v = kept(SHAPE); return { shape: v === 'block' || v === 'pot' || v === 'stand' ? v : splitterDefaults.purge.firstShape }; });
export function choosePieceShape(shape: PieceShape): void {
  usePieceShape.setState({ shape });
  try {
    localStorage.setItem(SHAPE, shape);
  } catch { /* kept until the page is closed */ }
}
/** What stands beside a whole figure in several colors in place of the prime tower, on a printer with several tools; null: the usual tower. A choice of this browser. */
export const useTowerUse = create<{ use: UsefulShape | null }>(() => { const v = kept(TOWER) ?? undefined; return { use: isUseful(v) ? v : null }; });
export function chooseTowerUse(use: UsefulShape | null): void {
  useTowerUse.setState({ use });
  try {
    if (use) localStorage.setItem(TOWER, use);
    else localStorage.removeItem(TOWER);
  } catch { /* kept until the page is closed */ }
}
/** One after another: with a purge piece of this size and shape, or (`bare`) with none. */
export const turnsOf = (order: Exclude<Order, 'layers' | 'plates'>, shape: PieceShape = usePieceShape.getState().shape): { inTurn: true; purgeMm3?: number; shape?: PieceShape; noPiece?: true } => ({ inTurn: true, ...(order === 'bare' ? { noPiece: true } : { purgeMm3: splitterDefaults.purge.sizes[order], ...(shape !== 'block' && { shape }) }) });
export const useOrder = create<{ order: Order }>(() => { const v = kept(ORDER); return { order: isOrder(v) ? v : 'layers' }; });
export function chooseOrder(order: Order): void {
  useOrder.setState({ order });
  try {
    localStorage.setItem(ORDER, order);
  } catch { /* kept until the page is closed */ }
}
export function choosePrinter(id: string | null): void {
  useSplitPrinter.setState({ id });
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch { /* kept until the page is closed */ }
}
const PARTS_TOO = 'charm-studio:second-nozzle-parts';
/** The printers whose second nozzle may print parts too. On all others nothing goes there: small parts from it came out badly on a real printer. A choice of this browser. */
export const useSecondNozzle = create<{ partsToo: readonly string[] }>(() => {
  try {
    const v: unknown = JSON.parse(kept(PARTS_TOO) ?? '[]');
    return { partsToo: Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [] };
  } catch {
    return { partsToo: [] };
  }
});
export function chooseSecondNozzle(id: string, parts: boolean): void {
  const partsToo = [...useSecondNozzle.getState().partsToo.filter((p) => p !== id), ...(parts ? [id] : [])];
  useSecondNozzle.setState({ partsToo });
  try {
    localStorage.setItem(PARTS_TOO, JSON.stringify(partsToo));
  } catch { /* kept until the page is closed */ }
}
const WAY = 'charm-studio:splitter-profile';
/** The profile and the nozzle a split model is printed with. Choices of this browser, like the printer. */
export interface SplitWay { strategy: StrategyKind; nozzleMm: number; /** Undefined: the usual one of the printer. */ bedType?: string | undefined }
/** What Balanced is for a figure. */
export const BALANCED: StrategyKind = 'figure-balanced';
/** The profiles of a figure in the words of the page. All are as strong; they differ in how fine the outside is. */
export const FIGURE_QUALITIES: readonly { id: StrategyKind; name: string; text: string }[] = [
  { id: 'figure-speed', name: 'Speed', text: 'Steep walls get thicker layers' },
  { id: BALANCED, name: 'Balanced', text: 'Good for most things' },
  { id: 'figure-quality', name: 'Quality', text: 'Finer layers, slower outside' },
  { id: 'figure-ultra', name: 'Ultra', text: 'Finest layers everywhere' },
];
export const SPLIT_PROFILES: readonly StrategyKind[] = FIGURE_QUALITIES.map((q) => q.id);
/** Names that a profile was kept under before, each with the one that is nearest to it now. */
const BEFORE: Readonly<Record<string, StrategyKind>> = { quick: 'figure-speed', 'max-speed': 'figure-speed', balanced: BALANCED, light: BALANCED, 'max-detail': 'figure-ultra' };
/** The profile that was kept under this name. */
export const splitProfile = (id: unknown): StrategyKind | undefined => SPLIT_PROFILES.find((p) => p === id || (typeof id === 'string' && Object.hasOwn(BEFORE, id) && p === BEFORE[id]));
/** The name that settings of one's own are kept under with it: the same as before. */
export const profileName = (s: StrategyKind): string => ({ 'figure-speed': 'max-speed', 'figure-balanced': 'balanced', 'figure-ultra': 'max-detail' } as Partial<Record<StrategyKind, string>>)[s] ?? s;
const usualWay: SplitWay = { strategy: splitProfile(splitterDefaults.project.strategy)!, nozzleMm: splitterDefaults.project.nozzleMm };
export const useSplitWay = create<SplitWay>(() => {
  try {
    const v = JSON.parse(kept(WAY) ?? '{}') as Partial<SplitWay> | null;
    return { strategy: splitProfile(v?.strategy) ?? usualWay.strategy, nozzleMm: typeof v?.nozzleMm === 'number' && v.nozzleMm > 0 && v.nozzleMm < 2 ? v.nozzleMm : usualWay.nozzleMm, ...(typeof v?.bedType === 'string' && { bedType: v.bedType }) };
  } catch {
    return usualWay;
  }
});
export function chooseSplitWay(change: Partial<SplitWay>): void {
  useSplitWay.setState(change);
  try {
    localStorage.setItem(WAY, JSON.stringify(useSplitWay.getState()));
  } catch { /* kept until the page is closed */ }
}
/** As far as this printer has it: another printer may not have the nozzle or the plate that was chosen. */
export function splitWayFor(catalog: BambuCatalog | null, id: string | null, way: SplitWay): SplitWay {
  const model = catalog && id ? printerById(catalog, id) : undefined;
  if (!model) return way;
  return { ...way, ...(!model.presets.some((p) => p.nozzleMm === way.nozzleMm) && { nozzleMm: usualWay.nozzleMm }), ...(way.bedType && !plateTypesFor(model).includes(way.bedType) && { bedType: undefined }) };
}
export function plateOf(catalog: BambuCatalog | null, id: string | null): PlateSize {
  const printer = catalog && id ? printerById(catalog, id) : undefined, { width, depth } = modelingDefaults.buildPlate, g = plateGeometry(printer ?? null, { width, depth, height: width }, 0);
  return { name: printer?.name ?? `${width} mm plate`, widthMm: g.widthMm, depthMm: g.depthMm, heightMm: g.heightMm };
}

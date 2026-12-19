import type { stickerPresets, stickerSheet } from '@charm-studio/defaults';
import type { Vec2 } from '@charm-studio/contours';

export type Preset = typeof stickerPresets[number];
export type Zone = { x: number; y: number; width: number; height: number };
export type Sheet = typeof stickerSheet & { zones: Zone[] };
export type Move = { page: number; index: number; id: number; x: number; y: number };
export type Stroke = { points: Vec2[]; mode: 'add' | 'erase'; tolerance: number };
export interface Item {
  id: number;
  ref: number;
  name: string;
  strokes: Stroke[];
  width: number;
  height: number;
  locked: boolean;
  quantity: number;
  rotation: number;
  dpi: number;
  preset: Preset;
  approved: boolean;
  revision: number;
}
export interface Job {
  version: 1;
  customer: string;
  name: string;
  next: number;
  references: { name: string; url: string }[];
  items: Item[];
  sheet: Sheet;
  moves?: Move[];
}
export const units = { mm: 1, cm: 10, in: 25.4 };
export function size(width: number, height: number, axis: 'width' | 'height' | 'longest', value: number, locked: boolean) {
  const horizontal = axis === 'width' || (axis === 'longest' && width >= height);
  const ratio = value / (horizontal ? width : height);
  return {
    width: horizontal ? value : locked ? width * ratio : width,
    height: horizontal ? locked ? height * ratio : height : value,
  };
}
export const pixels = (mm: number, dpi: number) => Math.max(1, Math.round(mm * dpi / 25.4));
export const slug = (name: string) => name.normalize().replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 48) || 'Untitled';
export const stem = (i: Item) => `${i.id}-${slug(i.name)}-${i.width.toFixed(2)}x${i.height.toFixed(2)}mm-r${i.revision}`;

export function applyPreset(job: Job, preset: Preset, ids: number[]) {
  return { ...job, items: job.items.map(i => ids.includes(i.id)
    ? { ...i, preset: { ...preset }, revision: i.revision + 1 } : i) };
}

export function readJob(json: string): Job {
  const job: Job & { provider?: string } = JSON.parse(json);
  const positive = (n: number) => Number.isFinite(n) && n > 0 && n <= 5000;
  const nonnegative = (n: number) => n === 0 || positive(n);
  const label = (s: string) => typeof s === 'string';
  const integer = (n: number) => Number.isSafeInteger(n) && n > 0;
  const invalid = () => { throw new Error('Invalid or unsupported sticker project.'); };
  if (job?.version !== 1 || job.provider !== undefined && job.provider !== 'connected-rgba-lasso-v1'
    || !integer(job.next) || !label(job.name) || !label(job.customer)
    || !Array.isArray(job.references) || !Array.isArray(job.items) || !job.sheet) invalid();
  const s = job.sheet;
  if (!positive(s.width) || !positive(s.height) || !nonnegative(s.margin) || !label(s.paper)
    || typeof s.rotate !== 'boolean' || !Array.isArray(s.zones)
    || s.zones.some(z => !nonnegative(z.x) || !nonnegative(z.y) || !positive(z.width) || !positive(z.height))) invalid();
  for (const r of job.references) {
    if (!label(r.name) || !label(r.url) || !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(r.url)) invalid();
  }
  const ids = new Set<number>();
  for (const i of job.items) {
    const p = i.preset;
    if (!integer(i.id) || ids.has(i.id) || i.id >= job.next || !integer(i.revision) || !label(i.name)
      || !Number.isInteger(i.ref) || !job.references[i.ref] || !positive(i.width) || !positive(i.height)
      || !integer(i.quantity) || i.quantity > 500 || !Number.isFinite(i.rotation) || ![0,300,600].includes(i.dpi)
      || typeof i.locked !== 'boolean' || typeof i.approved !== 'boolean' || !Array.isArray(i.strokes)
      || !p || ![p.name,p.material,p.cut,p.setting,p.printer,p.pressure].every(label)
      || !/^#[0-9a-f]{6}$/i.test(p.color) || !integer(p.passes) || typeof p.holes !== 'boolean'
      || ![p.border,p.bleed,p.smoothing,p.spacing,p.minArea,p.minWidth,Math.abs(p.offset)].every(nonnegative)
      || !Number.isFinite(p.offset)) invalid();
    ids.add(i.id);
    for (const a of i.strokes) {
      if (!['add','erase'].includes(a.mode) || !nonnegative(a.tolerance) || !Array.isArray(a.points)
        || !a.points.length || a.points.some(v => !Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite))) invalid();
    }
  }
  // Archive layouts are derived and may be stale after editing.
  const { version, customer, name, next, references, items, sheet, moves } = job;
  if (moves !== undefined && (!Array.isArray(moves) || moves.some(m => !ids.has(m.id)
    || !Number.isInteger(m.page) || !Number.isInteger(m.index)
    || !Number.isFinite(m.x) || !Number.isFinite(m.y)))) invalid();
  return { version, customer, name, next, references, items, sheet, ...(moves ? { moves } : {}) };
}

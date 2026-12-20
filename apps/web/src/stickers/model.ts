import type { stickerPresets, stickerSheet } from '@charm-studio/defaults';
import type { Vec2 } from '@charm-studio/contours';
import type { Task } from './instructions';
import type { Audit } from './quality';

export type Provenance = {
  usage?:import('@charm-studio/core').GpuUsage;
  provider:string; model:string; revision:string; parameters:Record<string,unknown>;
  inputHash:string; maskHash:string; timestamp:string; authorisation:string;
};
export type Version = Audit & {
  width:number; height:number; rgba:string; inferred:string; mask:string; raw?:string;
  parent:number; records:Provenance[];
};

export type Preset = typeof stickerPresets[number];
export type Zone = { x: number; y: number; width: number; height: number };
export type Sheet = typeof stickerSheet & { zones: Zone[] };
export type Move = { page: number; index: number; id: number; x: number; y: number };
export type Stroke = { points: Vec2[]; mode: 'add' | 'erase'; tolerance: number };
export interface Item {
  versions?:Version[];
  selected?:number;
  final?:number;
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
  version: 2;
  tasks?:Task[];
  interpretation?:Provenance;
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
    ? revise(i,{preset:{...preset}}) : i) };
}

export function revise(item:Item,patch:Partial<Item>):Item {
  const next={...item,...patch,approved:patch.approved===true,revision:item.revision+1};
  if(next.approved) next.final=next.selected??-1;
  return next;
}

export function validTask(t:Task) {
  if(!t || Object.values(t).some(v=>typeof v!=='string'&&typeof v!=='number')) return false;
  switch(t?.kind) {
    case 'extract': return Number.isSafeInteger(t.count)&&t.count>0;
    case 'replace': return typeof t.from==='string'&&typeof t.to==='string'&&!!t.from.trim()&&!!t.to.trim();
    case 'size': return typeof t.target==='string'&&!!t.target.trim()&&['width','height'].includes(t.axis)&&Number.isFinite(t.mm)&&t.mm>0&&t.mm<=5000;
    case 'border': return Number.isFinite(t.mm)&&t.mm>=0&&t.mm<=100&&/^#[a-f0-9]{6}$/i.test(t.color);
    case 'preset': return typeof t.name==='string';
    case 'arrange': return typeof t.paper==='string'&&t.goal==='fewest';
    default: return false;
  }
}

function validRecord(r:Provenance) {
  return !!r && (r.usage===undefined || !!r.usage &&
    [r.usage.executionMs,r.usage.delayMs,r.usage.estimatedUSD].every(n=>Number.isFinite(n)&&n>=0)) && [r.provider,r.model,r.revision,r.timestamp,r.authorisation].every(v=>typeof v==='string')
    && !!r.parameters && typeof r.parameters==='object' && [r.inputHash,r.maskHash].every(s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s));
}

export function readJob(json: string): Job {
  const job: Job & { provider?: string } = JSON.parse(json);
  const positive = (n: number) => Number.isFinite(n) && n > 0 && n <= 5000;
  const nonnegative = (n: number) => n === 0 || positive(n);
  const label = (s: string) => typeof s === 'string';
  const integer = (n: number) => Number.isSafeInteger(n) && n > 0;
  const invalid = () => { throw new Error('Invalid or unsupported sticker project.'); };
  const legacy=Number(job?.version)===1;
  if (![1,2].includes(job?.version) || job.provider !== undefined && job.provider !== 'connected-rgba-lasso-v1'
    || !integer(job.next) || !label(job.name) || !label(job.customer)
    || !Array.isArray(job.references) || !Array.isArray(job.items) || !job.sheet) invalid();
  if (job.tasks!==undefined && (legacy || !Array.isArray(job.tasks)||!job.tasks.every(validTask))) invalid();
  if(job.interpretation!==undefined && (legacy||!validRecord(job.interpretation))) invalid();
  const s = job.sheet;
  if (!positive(s.width) || !positive(s.height) || !nonnegative(s.margin) || !label(s.paper)
    || typeof s.rotate !== 'boolean' || !Array.isArray(s.zones)
    || s.zones.some(z => !nonnegative(z.x) || !nonnegative(z.y) || !positive(z.width) || !positive(z.height))) invalid();
  for (const r of job.references) {
    if (!label(r.name) || !label(r.url) || !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(r.url)) invalid();
  }
  const ids = new Set<number>();
  for (const i of job.items) {
    if (legacy && (i.versions!==undefined||i.selected!==undefined||i.final!==undefined)) invalid();
    if (i.versions!==undefined && !Array.isArray(i.versions)) invalid();
    for(const index of [i.selected,i.final]) if(index!==undefined &&
      (!Number.isInteger(index)||index< -1||index>=(i.versions?.length??0))) invalid();
    if(i.approved && (i.final??-1)!==(i.selected??-1)) invalid();
    for(const [k,v] of (i.versions??[]).entries()) {
      if(!integer(v.width)||!integer(v.height)||v.width*v.height>24000000||
        !Number.isInteger(v.parent)||v.parent< -1||v.parent>=k||
        ![v.rgba,v.mask,v.inferred,...(v.raw===undefined?[]:[v.raw])].every(s=>label(s)&&/^[A-Za-z0-9+/]+=*$/.test(s))||
        !Array.isArray(v.records)||!v.records.length||!v.records.every(validRecord)||
        [v.expected,v.detected].some(s=>s!==undefined&&!label(s))||
        v.changes!==undefined&&(!Number.isSafeInteger(v.changes)||v.changes<0)) invalid();
    }
    const selected=i.versions?.[i.selected??-1];
    if(i.approved && selected?.expected && selected.detected!==undefined && selected.expected.normalize()!==selected.detected.normalize()) invalid();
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
  const { customer, name, next, references, items, sheet, moves, tasks } = job;
  if (moves !== undefined && (!Array.isArray(moves) || moves.some(m => !ids.has(m.id)
    || !Number.isInteger(m.page) || !Number.isInteger(m.index)
    || !Number.isFinite(m.x) || !Number.isFinite(m.y)))) invalid();
  return { version:2, customer, name, next, references, items, sheet, ...(moves ? { moves } : {}),...(tasks?{tasks}:{}),
    ...(job.interpretation?{interpretation:job.interpretation}:{}) };
}

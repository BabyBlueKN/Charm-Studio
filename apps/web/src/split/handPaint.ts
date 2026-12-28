/**
 * Painting a model and its parts with filaments: what was chosen, as it is kept with the model. Plain functions, without the app around
 * them. The colours of the file stay as they are: each of its few colours gets a filament (`chosen`, else the one that fits best), and a part
 * can have filaments of its own on top (`hand`, packages/mesh/src/coats.ts). No cut is made again for it.
 */
import { isVendorId } from '@charm-studio/catalog';
import type { Coat, CoatPaint } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { FINISHES, type Finish, type OwnedSpool, type PaintWay } from '../printing/spools';
import type { CutStep } from './recipe';

/** `hex`: its colour, so that it shows before the list of filaments is there. */
export interface FilamentCoat extends Coat, OwnedSpool { hex: string }
export type HandPaint = CoatPaint<FilamentCoat>;
/** No more filaments can be told apart on one part (`coatsOn`). */
export const MOST_COATS = 254;
/** Everything that was chosen about filaments. Only what differs from the start is there. */
export interface Paint {
  /** How filaments are found, once somebody chose. */
  way?: PaintWay;
  most?: number;
  finish?: Finish;
  /** Colours that are not needed: they take the nearest of the others. */
  left?: readonly string[];
  /** The filament a colour of the model gets everywhere, chosen by hand. */
  chosen?: Readonly<Record<string, OwnedSpool>>;
  /** Printed with the colours on the surface, or with one filament for each part. Missing: as is usual for so many parts. */
  painted?: boolean;
  /** What was put on by hand, by the part it was put on. A part without an entry goes by the part it was cut from. */
  hand?: Readonly<Record<string, HandPaint>>;
  /** "Paint with these filaments" was pressed. */
  on?: true;
}
export const NO_PAINT: Paint = {};
export const isBare = (p: Paint): boolean => Object.keys(p).length === 0;

/** Only what says something, in one order, so that two that are alike read alike. Lists keep being the same objects. */
export function tidyPaint(p: Paint): Paint {
  return {
    ...(p.way && { way: p.way }), ...(p.most !== undefined && p.most !== splitterDefaults.filaments.most && { most: p.most }), ...(p.finish && { finish: p.finish }),
    ...(p.left?.length && { left: p.left }), ...(p.chosen && Object.keys(p.chosen).length && { chosen: p.chosen }), ...(p.painted !== undefined && { painted: p.painted }), ...(p.hand && Object.keys(p.hand).length && { hand: p.hand }), ...(p.on && { on: true as const }),
  };
}

const HEX = /^#[0-9a-f]{6}$/i, INK = /^#([0-9a-f]{6}|[0-9a-f]{8,16})$/i;
const text = (v: unknown, most = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= most;
const spoolIn = (v: unknown): OwnedSpool | null => { const s = v as Partial<OwnedSpool> | null; return s && typeof s === 'object' && text(s.productId) && text(s.colour) ? { productId: s.productId, colour: s.colour } : null; };
const record = (v: unknown): [string, unknown][] => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).slice(0, 5000) : []);
function handIn(v: unknown): HandPaint | null {
  const p = v as Partial<HandPaint> | null;
  if (!p || typeof p !== 'object' || !Number.isInteger(p.triangles) || p.triangles! <= 0 || !Array.isArray(p.coats) || p.coats.length > MOST_COATS) return null;
  const coats = p.coats.map((c): FilamentCoat | null => { const s = spoolIn(c), hex = (c as Partial<FilamentCoat> | null)?.hex, on = (c as Partial<FilamentCoat> | null)?.on; return s && typeof hex === 'string' && HEX.test(hex) && (on === undefined || typeof on === 'string') ? { ...s, hex, ...(on !== undefined && { on }) } : null; });
  return coats.every((c) => c !== null) ? { triangles: p.triangles!, coats: coats as FilamentCoat[] } : null;
}
/** What was kept. Whatever cannot be read is left out: paint never stops a model from opening. */
export function readPaint(raw: unknown): Paint {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return NO_PAINT;
  const p = raw as Record<string, unknown>, w = p['way'] as Partial<PaintWay> | undefined, [least, most] = splitterDefaults.filaments.mostRange, n = p['most'];
  return tidyPaint({
    ...(w && typeof w === 'object' && (w.from === 'all' || w.from === 'mine') && { way: { from: w.from, bambu: w.bambu !== false, auto: w.auto !== false } }),
    ...(Number.isInteger(n) && (n as number) >= least && (n as number) <= most && { most: n as number }),
    ...(FINISHES.includes(p['finish'] as Finish) && { finish: p['finish'] as Finish }),
    ...(Array.isArray(p['left']) && { left: p['left'].filter((h): h is string => typeof h === 'string' && INK.test(h)).slice(0, 300) }),
    chosen: Object.fromEntries(record(p['chosen']).flatMap(([k, v]) => { const s = spoolIn(v); return s && INK.test(k) ? [[k, s]] : []; })),
    hand: Object.fromEntries(record(p['hand']).flatMap(([k, v]) => { const h = handIn(v); return h && /^[0-9]+(\.[0-9]+)*$/.test(k) ? [[k, h]] : []; })),
    ...(typeof p['painted'] === 'boolean' && { painted: p['painted'] }), ...(p['on'] === true && { on: true as const }),
  });
}

/** Something in it is of another brand than Bambu Lab: it is only known once those are loaded. */
export const namesBrands = (p: Paint): boolean => [...Object.values(p.chosen ?? {}), ...Object.values(p.hand ?? {}).flatMap((h) => h.coats)].some((s) => isVendorId(s.productId));

/** Where the coats of a part are looked for: at the part itself, else at what it was made from, the nearest first. */
export function handFrom(hand: Paint['hand'], key: string, cuts: readonly CutStep[]): { key: string; paint: HandPaint }[] {
  if (!hand) return [];
  const out: { key: string; paint: HandPaint }[] = [], add = (k: string): void => { const paint = hand[k]; if (paint) out.push({ key: k, paint }); };
  for (let k = key; k; k = k.slice(0, Math.max(0, k.lastIndexOf('.')))) {
    add(k);
    // A model touched up again is called by how many places were: `0.3` comes from `0.2`, not from what `0` was before the first of them.
    const up = k.slice(0, Math.max(0, k.lastIndexOf('.'))), n = Number(k.slice(k.lastIndexOf('.') + 1));
    if (cuts.some((c) => 'touch' in c && c.part === up && c.touch.marks.length >= n)) for (let i = n - 1; i > 0; i--) add(`${up}.${i}`);
  }
  return out;
}
/** For the worker: every part that may have coats, with where to look for them. */
export type HandNow = Record<string, { key: string; paint: HandPaint }[]>;
export function handNow({ paint, parts, cuts }: { paint: Paint; parts: readonly { key: string }[]; cuts: readonly CutStep[] }): HandNow {
  return Object.fromEntries(parts.flatMap(({ key }) => { const from = handFrom(paint.hand, key, cuts); return from.length ? [[key, from]] : []; }));
}

export const spoolId = (s: OwnedSpool): string => `${s.productId}\n${s.colour}`;
/** A filament put on by hand is a colour of its own beside those of the model. It is named by eight digits or more, so it is never taken for one of them. */
export const isHandInk = (id: string): boolean => id.length > 7;
export interface HandInk { id: string; spool: FilamentCoat }
/** The filaments that are on these parts by hand, each once, always in the same order and by the same names. */
export function handInks(hand: HandNow): HandInk[] {
  const all = new Map<string, FilamentCoat>();
  for (const from of Object.values(hand)) for (const { paint } of from) for (const c of paint.coats) if (!all.has(spoolId(c))) all.set(spoolId(c), { productId: c.productId, colour: c.colour, hex: c.hex });
  const taken = new Set<string>();
  let more = 0;
  return [...all].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, spool]) => {
    // Two filaments of the same hex code still are two.
    let end = 0;
    for (let i = 0; i < key.length; i++) end = (end * 31 + key.charCodeAt(i)) % 64;
    const hex = spool.hex.toLowerCase(), short = Array.from({ length: 128 }, (_, i) => `${hex}${(255 - ((end + i) % 128)).toString(16).padStart(2, '0')}`).find((n) => !taken.has(n)), id = short ?? `${hex}00${(more++).toString(16).padStart(6, '0')}`;
    taken.add(id);
    return { id, spool };
  });
}
/** What each colour was given by hand, those put on parts among them. */
export const chosenWith = (chosen: Paint['chosen'], inks: readonly HandInk[]): Record<string, OwnedSpool> => ({ ...Object.fromEntries(inks.map(({ id, spool }) => [id, spool])), ...chosen });

/**
 * A filament that was put on by hand and later changed for another in the list: from now on the parts have that other one, so that painting with
 * the first again gives the first.
 */
export function settledPaint(p: Paint, inks: readonly HandInk[], hexOf: (s: OwnedSpool) => string | undefined): Paint {
  const to = new Map(inks.flatMap(({ id, spool }) => { const s = p.chosen?.[id]; return s ? [[spoolId(spool), s] as const] : []; }));
  if (!to.size) return p;
  const one = (c: FilamentCoat): FilamentCoat => { const s = to.get(spoolId(c)); return s ? { ...c, productId: s.productId, colour: s.colour, hex: hexOf(s) ?? c.hex } : c; };
  return { ...p, chosen: Object.fromEntries(Object.entries(p.chosen!).filter(([k]) => !isHandInk(k))), hand: Object.fromEntries(Object.entries(p.hand ?? {}).map(([k, h]) => [k, { ...h, coats: h.coats.map(one) }])) };
}
/** Everything chosen by hand goes: the filaments of colours, and what was put on parts, with the painted print that some of it asked for. How filaments are found stays. */
export const startAgain = ({ chosen: _, hand, left: __, painted, ...rest }: Paint): Paint => ({ ...rest, ...(painted !== undefined && !(painted && Object.values(hand ?? {}).some((h) => h.coats.some((c) => c.on !== undefined))) && { painted }) });
export const hasHand = (p: Paint): boolean => !!p.chosen || !!p.left || Object.values(p.hand ?? {}).some((h) => h.coats.length > 0);
